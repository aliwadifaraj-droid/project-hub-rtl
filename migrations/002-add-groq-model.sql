-- ============ approval_tokens new columns ==========
ALTER TABLE approval_tokens ADD COLUMN project_id TEXT;
ALTER TABLE approval_tokens ADD COLUMN signature_image TEXT;

-- ============ bot_settings new columns ==========
ALTER TABLE bot_settings ADD COLUMN groq_model TEXT NOT NULL DEFAULT 'qwen/qwen3.8-27b';
