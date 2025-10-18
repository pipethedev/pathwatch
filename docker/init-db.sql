-- Init script

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS organizations (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    api_key VARCHAR(255) UNIQUE NOT NULL,
    log_full_url BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS api_keys (
    id SERIAL PRIMARY KEY,
    token VARCHAR(255) UNIQUE NOT NULL,
    org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP,
    is_active BOOLEAN DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_projects_org_id ON projects(org_id);
CREATE INDEX IF NOT EXISTS idx_projects_api_key ON projects(api_key);
CREATE INDEX IF NOT EXISTS idx_api_keys_token ON api_keys(token);
CREATE INDEX IF NOT EXISTS idx_api_keys_org_id ON api_keys(org_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_project_id ON api_keys(project_id);

INSERT INTO organizations (name) VALUES ('Demo Organization')
ON CONFLICT DO NOTHING;

INSERT INTO projects (org_id, name, api_key, log_full_url)
VALUES (
    1,
    'Demo Project',
    'demo_api_key_' || uuid_generate_v4()::text,
    TRUE
)
ON CONFLICT (api_key) DO NOTHING;

INSERT INTO api_keys (token, org_id, project_id, name)
VALUES (
    'demo_token_' || uuid_generate_v4()::text,
    1,
    1,
    'Demo API Token'
)
ON CONFLICT (token) DO NOTHING;

DO $$
DECLARE
    sample_api_key VARCHAR(255);
    sample_token VARCHAR(255);
BEGIN
    SELECT api_key INTO sample_api_key FROM projects WHERE id = 1;
    SELECT token INTO sample_token FROM api_keys WHERE id = 1;

    RAISE NOTICE '=================================================';
    RAISE NOTICE 'PathWatch Sample Credentials';
    RAISE NOTICE '=================================================';
    RAISE NOTICE 'API Key (for collector): %', sample_api_key;
    RAISE NOTICE 'API Token (for queries): %', sample_token;
    RAISE NOTICE '=================================================';
END $$;
