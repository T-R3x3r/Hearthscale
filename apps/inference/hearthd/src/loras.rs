//! LoRA adapters and the models each fits. An image adapter fits by its
//! tensor shapes alone: a model fits where it holds, for each changed layer,
//! a weight of the same input size whose output is a whole multiple of the
//! layer's, since query, key and value may be one fused weight.

use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};

use crate::fail::fail;
use crate::library::{self, ModelRecord};

pub const MOST_WEIGHT: f64 = 2.0;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Applied {
    pub adapter: String,
    #[serde(default = "full")]
    pub weight: f64,
}

fn full() -> f64 {
    1.0
}

pub fn resolve<'a>(
    applied: &[Applied],
    model: &ModelRecord,
    library: &'a [ModelRecord],
) -> Result<Vec<(&'a ModelRecord, f64)>> {
    let mut found = Vec::with_capacity(applied.len());
    let mut files = HashMap::with_capacity(applied.len());
    for named in applied {
        if !named.weight.is_finite() || named.weight.abs() > MOST_WEIGHT {
            return Err(fail(
                "invalid_config",
                format!("A LoRA adapter's weight is from -{MOST_WEIGHT} to {MOST_WEIGHT}"),
            ));
        }
        let adapter = library
            .iter()
            .find(|m| m.id == named.adapter && library::is_adapter(m) && library::present(m))
            .ok_or_else(|| {
                fail(
                    "invalid_config",
                    format!("{} is not an installed LoRA adapter", named.adapter),
                )
            })?;
        let path = library::weights_path(adapter).ok_or_else(|| {
            fail(
                "invalid_config",
                format!("{} has no weights file", adapter.name),
            )
        })?;
        if let Some(before) = files.insert(path, adapter) {
            return Err(fail(
                "invalid_config",
                if before.id == adapter.id {
                    format!("{} is named twice", adapter.name)
                } else {
                    format!("{} and {} are the same file", before.name, adapter.name)
                },
            ));
        }
        if !fits(adapter, model)? {
            return Err(fail(
                "invalid_config",
                format!("{} does not fit {}", adapter.name, model.name),
            ));
        }
        found.push((adapter, named.weight));
    }
    Ok(found)
}

/// The (input, output) size of each changed layer.
pub type Changes = Vec<(u64, u64)>;

/// (input half, output half) suffixes: kohya, PEFT, diffusers, LyCORIS LoHa.
const HALVES: [(&str, &str); 5] = [
    (".lora_down.weight", ".lora_up.weight"),
    (".lora_A.weight", ".lora_B.weight"),
    (".lora_A.default.weight", ".lora_B.default.weight"),
    (".lora.down.weight", ".lora.up.weight"),
    (".hada_w1_b", ".hada_w1_a"),
];

/// Tensor dimensions are innermost first.
fn changes_of(tensors: &HashMap<String, Vec<u64>>) -> Result<Option<Changes>> {
    let mut changes = Changes::new();
    for (name, input) in tensors {
        for (first, second) in HALVES {
            let Some(stem) = name.strip_suffix(first) else {
                continue;
            };
            let Some(output) = tensors.get(&format!("{stem}{second}")) else {
                continue;
            };
            if input.contains(&0) || output.contains(&0) {
                bail!("The LoRA adapter's layer {stem} has a size of 0");
            }
            if input.len() >= 2 && output.len() >= 2 {
                changes.push((input[input.len() - 2], output[output.len() - 1]));
            }
        }
    }
    Ok((!changes.is_empty()).then_some(changes))
}

fn safetensors_directory(reader: &mut impl Read) -> Result<HashMap<String, Vec<u64>>> {
    let mut tensors = HashMap::new();
    crate::diffusion_families::safetensors(reader, |name, dims| {
        tensors.insert(name.to_owned(), dims.to_vec());
    })?;
    Ok(tensors)
}

fn directory(path: &Path) -> Result<HashMap<String, Vec<u64>>> {
    let mut reader = std::io::BufReader::new(std::fs::File::open(path)?);
    match path.extension().and_then(|ext| ext.to_str()) {
        Some(ext) if ext.eq_ignore_ascii_case("safetensors") => safetensors_directory(&mut reader),
        Some(ext) if ext.eq_ignore_ascii_case("gguf") => {
            let mut tensors = HashMap::new();
            crate::gguf::tensors(&mut reader, |name, dims| {
                tensors.insert(name.to_owned(), dims.to_vec());
            })?;
            Ok(tensors)
        }
        _ => bail!("The Server reads the tensors of GGUF and safetensors files only"),
    }
}

pub fn of_safetensors(bytes: &[u8]) -> Result<Option<Changes>> {
    changes_of(&safetensors_directory(&mut std::io::Cursor::new(bytes))?)
}

/// Input size to the output sizes of the weights of that input.
type Shapes = HashMap<u64, HashSet<u64>>;

type Kept<T> = Mutex<HashMap<(PathBuf, u64), T>>;

fn cached<T: Clone>(kept: &Kept<T>, path: &Path, make: impl FnOnce() -> Result<T>) -> Result<T> {
    let key = (path.to_owned(), std::fs::metadata(path)?.len());
    if let Some(found) = kept.lock().unwrap().get(&key) {
        return Ok(found.clone());
    }
    let made = make()?;
    kept.lock().unwrap().insert(key, made.clone());
    Ok(made)
}

pub fn of_file(path: &Path) -> Result<Option<Arc<Changes>>> {
    static KEPT: OnceLock<Kept<Option<Arc<Changes>>>> = OnceLock::new();
    cached(KEPT.get_or_init(Default::default), path, || {
        Ok(changes_of(&directory(path)?)?.map(Arc::new))
    })
}

fn shapes_of(path: &Path) -> Result<Arc<Shapes>> {
    static KEPT: OnceLock<Kept<Arc<Shapes>>> = OnceLock::new();
    cached(KEPT.get_or_init(Default::default), path, || {
        let mut shapes = Shapes::new();
        for dims in directory(path)?.values().filter(|dims| dims.len() >= 2) {
            shapes
                .entry(dims[dims.len() - 2])
                .or_default()
                .insert(dims[dims.len() - 1]);
        }
        Ok(Arc::new(shapes))
    })
}

pub fn architecture(record: &ModelRecord) -> Result<String> {
    static KEPT: OnceLock<Kept<String>> = OnceLock::new();
    let path = library::weights_path(record)
        .ok_or_else(|| anyhow::anyhow!("{} has no weights file", record.name))?;
    cached(KEPT.get_or_init(Default::default), &path, || {
        Ok(library::gguf_info(record)?.architecture)
    })
}

pub fn shapes_fit(changes: &[(u64, u64)], model: &ModelRecord) -> Result<bool> {
    let all = model
        .files
        .iter()
        .map(|file| shapes_of(&library::file_path(&model.id, file)))
        .collect::<Result<Vec<_>>>()?;
    Ok(changes.iter().all(|(input, output)| {
        all.iter().any(|shapes| {
            shapes.get(input).is_some_and(|outputs| {
                outputs
                    .iter()
                    .any(|size| size.checked_rem(*output) == Some(0))
            })
        })
    }))
}

pub fn fits(adapter: &ModelRecord, model: &ModelRecord) -> Result<bool> {
    if model.engine != adapter.engine || library::is_auxiliary(model) {
        return Ok(false);
    }
    if adapter.engine == crate::sd::ENGINE {
        if model.role != "image" {
            return Ok(false);
        }
        let Some(changes) = library::weights_path(adapter)
            .map(|path| of_file(&path))
            .transpose()?
            .flatten()
        else {
            return Ok(false);
        };
        return shapes_fit(&changes, model);
    }
    Ok(architecture(adapter)? == architecture(model)?)
}

pub fn fitting(adapter: &ModelRecord, models: &[ModelRecord]) -> Vec<String> {
    models
        .iter()
        .filter(|model| library::present(model))
        .filter(|model| match fits(adapter, model) {
            Ok(fits) => fits,
            Err(error) => {
                tracing::warn!(adapter = %adapter.id, model = %model.id, "Matching a LoRA adapter: {error:#}");
                false
            }
        })
        .map(|model| model.id.clone())
        .collect()
}
