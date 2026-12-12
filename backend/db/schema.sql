SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.scam_scenarios', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.scam_scenarios (
        scenario_id nvarchar(80) NOT NULL CONSTRAINT PK_scam_scenarios PRIMARY KEY,
        title nvarchar(200) NOT NULL,
        description nvarchar(max) NOT NULL
    );
END;

IF OBJECT_ID(N'dbo.kb_documents', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.kb_documents (
        document_id nvarchar(100) NOT NULL CONSTRAINT PK_kb_documents PRIMARY KEY,
        scenario_id nvarchar(80) NOT NULL,
        title nvarchar(300) NOT NULL,
        source_name nvarchar(200) NOT NULL,
        source_url nvarchar(2048) NOT NULL,
        published_at date NULL,
        content nvarchar(max) NOT NULL,
        embedding vector(768) NOT NULL,
        CONSTRAINT FK_kb_documents_scam_scenarios FOREIGN KEY (scenario_id)
            REFERENCES dbo.scam_scenarios (scenario_id)
    );

    CREATE INDEX IX_kb_documents_scenario_id ON dbo.kb_documents (scenario_id);
END;

COMMIT TRANSACTION;
