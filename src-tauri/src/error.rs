use serde::Serialize;
use std::fmt;

/// Structured backend error taxonomy for Taut Tauri commands.
///
/// Implements `Display` and `From<TautError> for String` so command boundaries stay
/// readable and backwards-compatible while enabling typed error codes (`code()` / `Serialize`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TautError {
    UnauthorizedPath(String),
    InvalidUtf8(String),
    FileTooLarge { size_bytes: u64, limit_bytes: u64 },
    ReadOnlyTarget(String),
    NotFound(String),
    Io { context: String, detail: String },
    InvalidInput(String),
}

impl TautError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::UnauthorizedPath(_) => "UNAUTHORIZED_PATH",
            Self::InvalidUtf8(_) => "INVALID_UTF8",
            Self::FileTooLarge { .. } => "FILE_TOO_LARGE",
            Self::ReadOnlyTarget(_) => "READ_ONLY_TARGET",
            Self::NotFound(_) => "NOT_FOUND",
            Self::Io { .. } => "IO_ERROR",
            Self::InvalidInput(_) => "INVALID_INPUT",
        }
    }

    pub fn io(context: impl Into<String>, err: impl fmt::Display) -> Self {
        Self::Io {
            context: context.into(),
            detail: err.to_string(),
        }
    }
}

impl fmt::Display for TautError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnauthorizedPath(msg)
            | Self::ReadOnlyTarget(msg)
            | Self::NotFound(msg)
            | Self::InvalidInput(msg) => f.write_str(msg),
            Self::InvalidUtf8(detail) => write!(f, "File is not valid UTF-8: {detail}"),
            Self::FileTooLarge {
                size_bytes,
                limit_bytes,
            } => write!(
                f,
                "File is too large ({:.1} MB). Maximum supported document size is {} MB.",
                *size_bytes as f64 / (1024.0 * 1024.0),
                limit_bytes / (1024 * 1024)
            ),
            Self::Io { context, detail } => write!(f, "{context}: {detail}"),
        }
    }
}

impl std::error::Error for TautError {}

impl Serialize for TautError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        #[derive(Serialize)]
        struct Wire {
            code: &'static str,
            message: String,
        }

        Wire {
            code: self.code(),
            message: self.to_string(),
        }
        .serialize(serializer)
    }
}

impl From<TautError> for String {
    fn from(value: TautError) -> Self {
        value.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_and_serializes_structured_errors_consistently() {
        let auth_err = TautError::UnauthorizedPath(
            "Access denied: file path is outside authorized scope".into(),
        );
        assert_eq!(auth_err.code(), "UNAUTHORIZED_PATH");
        assert_eq!(
            String::from(auth_err.clone()),
            "Access denied: file path is outside authorized scope"
        );
        let json = serde_json::to_value(&auth_err).expect("serialize error");
        assert_eq!(json["code"], "UNAUTHORIZED_PATH");
        assert_eq!(
            json["message"],
            "Access denied: file path is outside authorized scope"
        );

        let size_err = TautError::FileTooLarge {
            size_bytes: 40 * 1024 * 1024,
            limit_bytes: 32 * 1024 * 1024,
        };
        assert_eq!(size_err.code(), "FILE_TOO_LARGE");
        assert!(size_err.to_string().contains("40.0 MB"));
        assert!(size_err.to_string().contains("32 MB"));

        let io_err = TautError::io("Failed to read file", "permission denied");
        assert_eq!(io_err.code(), "IO_ERROR");
        assert_eq!(io_err.to_string(), "Failed to read file: permission denied");
    }
}
