//! The picture of a PDF page that holds no text, as a scanner leaves it:
//! the page's largest image, handed on as it is stored where a vision
//! model reads that form.

use serde::{Deserialize, Serialize};

use crate::Error;

/// A page's picture: its media type and its bytes, as base64.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Picture {
    pub media_type: String,
    pub data: String,
}

/// The largest image of a PDF's page, counting from 1; none where the
/// page holds no image. An image stored in a form no vision model reads
/// is unreadable, its form named.
pub fn of_pdf(bytes: &[u8], page: usize) -> Result<Option<Picture>, Error> {
    use base64::Engine;
    let document =
        lopdf::Document::load_mem(bytes).map_err(|e| Error::Unreadable(e.to_string()))?;
    let pages = document.get_pages();
    let id = u32::try_from(page)
        .ok()
        .and_then(|number| pages.get(&number))
        .ok_or_else(|| Error::Unreadable(format!("the file has no page {page}")))?;
    let images = document
        .get_page_images(*id)
        .map_err(|e| Error::Unreadable(format!("the images of page {page}: {e}")))?;
    let Some(image) = images
        .iter()
        .max_by_key(|image| image.width.saturating_mul(image.height))
    else {
        return Ok(None);
    };
    match image.filters.as_deref().unwrap_or_default() {
        [filter] if filter == "DCTDecode" => Ok(Some(Picture {
            media_type: "image/jpeg".into(),
            data: base64::engine::general_purpose::STANDARD.encode(image.content),
        })),
        filters => Err(Error::Unreadable(format!(
            "the picture of page {page} is stored as {}, which no vision model reads",
            match filters {
                [] => "raw pixels".to_string(),
                filters => filters.join(" and "),
            }
        ))),
    }
}
