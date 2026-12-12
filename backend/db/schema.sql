-- Azure SQL Database: connect directly to the target database before running.
-- Compatible with SSMS and mssql.request().query(); no GO separators.
SET NOCOUNT ON;
SET XACT_ABORT ON;

-- Verify native VECTOR support before creating tables.
EXEC sys.sp_executesql N'
    DECLARE @q nvarchar(max) = N''[1'' + REPLICATE(N'',0'', 767) + N'']'';
    DECLARE @v vector(768) = CAST(@q AS vector(768));
    SELECT VECTOR_DISTANCE(''cosine'', @v, @v) AS vector_self_distance;
';

BEGIN TRY
    BEGIN TRANSACTION;

    -- Refuse the incompatible prototype schema without discarding its data.
    IF OBJECT_ID(N'dbo.kb_documents', N'U') IS NOT NULL
       AND (COL_LENGTH(N'dbo.kb_documents', N'id') IS NULL
         OR COL_LENGTH(N'dbo.kb_documents', N'source') IS NULL
         OR COL_LENGTH(N'dbo.kb_documents', N'url') IS NULL)
        THROW 50002, 'Legacy kb_documents detected. Migrate its columns and data before running this schema.', 1;

    IF OBJECT_ID(N'dbo.scenarios', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.scenarios (
            id nvarchar(80) NOT NULL CONSTRAINT PK_scenarios PRIMARY KEY,
            name nvarchar(200) NOT NULL,
            description nvarchar(max) NOT NULL
        );
    END;

    IF OBJECT_ID(N'dbo.kb_documents', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.kb_documents (
            id nvarchar(100) NOT NULL CONSTRAINT PK_kb_documents PRIMARY KEY,
            scenario_id nvarchar(80) NOT NULL,
            title nvarchar(300) NOT NULL,
            source nvarchar(200) NOT NULL,
            url nvarchar(2048) NULL,
            content nvarchar(max) NOT NULL,
            embedding vector(768) NOT NULL,
            CONSTRAINT FK_kb_documents_scenarios FOREIGN KEY (scenario_id)
                REFERENCES dbo.scenarios (id)
        );
        CREATE INDEX IX_kb_documents_scenario_id ON dbo.kb_documents (scenario_id);
    END;

    IF OBJECT_ID(N'dbo.blacklist', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.blacklist (
            id bigint IDENTITY(1, 1) NOT NULL CONSTRAINT PK_blacklist PRIMARY KEY,
            type nvarchar(50) NOT NULL,
            value nvarchar(2048) NOT NULL,
            note nvarchar(max) NULL
        );
        CREATE INDEX IX_blacklist_type ON dbo.blacklist (type);
    END;

    IF OBJECT_ID(N'dbo.check_logs', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.check_logs (
            request_id varchar(64) NOT NULL CONSTRAINT PK_check_logs PRIMARY KEY,
            source nvarchar(50) NOT NULL,
            level nvarchar(20) NOT NULL,
            scenario_id nvarchar(80) NULL,
            content_hash char(64) NOT NULL,
            created_at datetime2(3) NOT NULL
                CONSTRAINT DF_check_logs_created_at DEFAULT SYSUTCDATETIME(),
            CONSTRAINT FK_check_logs_scenarios FOREIGN KEY (scenario_id)
                REFERENCES dbo.scenarios (id)
        );
        CREATE INDEX IX_check_logs_created_at ON dbo.check_logs (created_at);
        CREATE INDEX IX_check_logs_content_hash ON dbo.check_logs (content_hash);
    END;

    IF OBJECT_ID(N'dbo.sms_logs', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.sms_logs (
            id bigint IDENTITY(1, 1) NOT NULL CONSTRAINT PK_sms_logs PRIMARY KEY,
            request_id varchar(64) NOT NULL,
            masked_phone nvarchar(32) NOT NULL,
            status nvarchar(30) NOT NULL,
            error_code nvarchar(100) NULL,
            created_at datetime2(3) NOT NULL
                CONSTRAINT DF_sms_logs_created_at DEFAULT SYSUTCDATETIME(),
            CONSTRAINT FK_sms_logs_check_logs FOREIGN KEY (request_id)
                REFERENCES dbo.check_logs (request_id)
        );
        CREATE INDEX IX_sms_logs_request_id ON dbo.sms_logs (request_id);
        CREATE INDEX IX_sms_logs_created_at ON dbo.sms_logs (created_at);
    END;

    IF OBJECT_ID(N'dbo.banks', N'U') IS NULL
        CREATE TABLE dbo.banks (
            bin char(6) NOT NULL PRIMARY KEY,
            name nvarchar(200) NOT NULL,
            aliases nvarchar(max) NOT NULL CHECK (ISJSON(aliases) = 1)
        );

    IF OBJECT_ID(N'dbo.brands', N'U') IS NULL
        CREATE TABLE dbo.brands (
            id nvarchar(80) NOT NULL PRIMARY KEY,
            name nvarchar(200) NOT NULL,
            official_domains nvarchar(max) NOT NULL CHECK (ISJSON(official_domains) = 1),
            keywords nvarchar(max) NOT NULL CHECK (ISJSON(keywords) = 1)
        );

    IF OBJECT_ID(N'dbo.text_rules', N'U') IS NULL
        CREATE TABLE dbo.text_rules (
            id nvarchar(80) NOT NULL PRIMARY KEY,
            phrases nvarchar(max) NOT NULL CHECK (ISJSON(phrases) = 1),
            message nvarchar(500) NOT NULL,
            enabled bit NOT NULL DEFAULT 1
        );

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
