pub const HUB_TASKS: &[&str] = &[
    "text-classification",
    "token-classification",
    "table-question-answering",
    "question-answering",
    "zero-shot-classification",
    "translation",
    "summarization",
    "feature-extraction",
    "text-generation",
    "fill-mask",
    "sentence-similarity",
    "text-to-speech",
    "text-to-audio",
    "automatic-speech-recognition",
    "audio-to-audio",
    "audio-classification",
    "audio-text-to-text",
    "voice-activity-detection",
    "depth-estimation",
    "image-classification",
    "object-detection",
    "image-segmentation",
    "text-to-image",
    "image-to-text",
    "image-to-image",
    "image-to-video",
    "unconditional-image-generation",
    "video-classification",
    "reinforcement-learning",
    "robotics",
    "tabular-classification",
    "tabular-regression",
    "tabular-to-text",
    "table-to-text",
    "multiple-choice",
    "text-ranking",
    "text-retrieval",
    "time-series-forecasting",
    "text-to-video",
    "image-text-to-text",
    "image-text-to-image",
    "image-text-to-video",
    "visual-question-answering",
    "document-question-answering",
    "zero-shot-image-classification",
    "graph-ml",
    "mask-generation",
    "zero-shot-object-detection",
    "text-to-3d",
    "image-to-3d",
    "image-feature-extraction",
    "video-text-to-text",
    "keypoint-detection",
    "visual-document-retrieval",
    "any-to-any",
    "video-to-video",
    "other",
];

pub fn declared(pipeline: Option<&str>, tags: &[String]) -> Vec<String> {
    let mut tasks = Vec::new();
    if let Some(task) = pipeline.filter(|task| !task.is_empty()) {
        tasks.push(task.to_owned());
    }
    for task in tags.iter().filter(|tag| HUB_TASKS.contains(&tag.as_str())) {
        if !tasks.contains(task) {
            tasks.push(task.clone());
        }
    }
    tasks
}

pub fn supported(role: &str) -> Option<&'static str> {
    match role {
        "chat" | "utility" => Some("text-generation"),
        "vision" => Some("image-text-to-text"),
        "image" => Some("text-to-image"),
        "video" => Some("text-to-video"),
        "speech" => Some("text-to-speech"),
        "music" => Some("text-to-audio"),
        "separation" => Some("audio-to-audio"),
        "upscale" => Some("image-to-image"),
        "transcription" => Some("automatic-speech-recognition"),
        "diarization" => Some("voice-activity-detection"),
        "embedding" => Some("feature-extraction"),
        "rerank" => Some("text-ranking"),
        _ => None,
    }
}
