-- Run after creating dbo.banks, dbo.brands and dbo.text_rules.
-- Insert initial catalog rows using the data files in backend/data.
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @banks_inserted int, @brands_inserted int, @text_rules_inserted int;

    INSERT INTO dbo.banks (bin, name, aliases)
    SELECT seed.bin, seed.name, seed.aliases
    FROM (VALUES
        (N'970436', N'Vietcombank', N'["vcb"]'),
        (N'970415', N'VietinBank', N'["ctg"]'),
        (N'970418', N'BIDV', N'[]'),
        (N'970405', N'Agribank', N'[]'),
        (N'970407', N'Techcombank', N'["tcb"]'),
        (N'970422', N'MB Bank', N'["mb","mb bank"]'),
        (N'970432', N'VPBank', N'["vpb"]'),
        (N'970416', N'ACB', N'[]'),
        (N'970423', N'TPBank', N'["tpb"]'),
        (N'970403', N'Sacombank', N'["stb"]'),
        (N'970441', N'VIB', N'[]'),
        (N'970443', N'SHB', N'[]'),
        (N'970437', N'HDBank', N'["hdb"]'),
        (N'970426', N'MSB', N'[]'),
        (N'970448', N'OCB', N'[]'),
        (N'970431', N'Eximbank', N'["eib"]'),
        (N'970440', N'SeABank', N'[]'),
        (N'970449', N'LPBank', N'["lpb","lienvietpostbank"]')
    ) AS seed (bin, name, aliases)
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.banks AS existing WITH (UPDLOCK, HOLDLOCK)
        WHERE existing.bin = seed.bin
    );
    SET @banks_inserted = @@ROWCOUNT;

    INSERT INTO dbo.brands (id, name, official_domains, keywords)
    SELECT seed.id, seed.name, seed.official_domains, seed.keywords
    FROM (VALUES
        (N'vietcombank', N'Vietcombank', N'["vietcombank.com.vn"]', N'["vietcombank","vcb"]'),
        (N'bidv', N'BIDV', N'["bidv.com.vn"]', N'["bidv"]'),
        (N'techcombank', N'Techcombank', N'["techcombank.com"]', N'["techcombank","tcb"]'),
        (N'vietinbank', N'VietinBank', N'["vietinbank.vn"]', N'["vietinbank"]'),
        (N'agribank', N'Agribank', N'["agribank.com.vn"]', N'["agribank"]'),
        (N'mb', N'MB', N'["mbbank.com.vn"]', N'["mbbank","mb"]'),
        (N'acb', N'ACB', N'["acb.com.vn"]', N'["acb"]'),
        (N'vib', N'VIB', N'["vib.com.vn"]', N'["vib"]'),
        (N'vpbank', N'VPBank', N'["vpbank.com.vn"]', N'["vpbank"]'),
        (N'tpbank', N'TPBank', N'["tpb.vn"]', N'["tpbank","tpb"]'),
        (N'sacombank', N'Sacombank', N'["sacombank.com.vn"]', N'["sacombank"]'),
        (N'shb', N'SHB', N'["shb.com.vn"]', N'["shb"]'),
        (N'hdbank', N'HDBank', N'["hdbank.com.vn"]', N'["hdbank"]'),
        (N'ocb', N'OCB', N'["ocb.com.vn"]', N'["ocb"]'),
        (N'momo', N'MoMo', N'["momo.vn"]', N'["momo"]'),
        (N'zalopay', N'ZaloPay', N'["zalopay.vn"]', N'["zalopay"]'),
        (N'vnpay', N'VNPAY', N'["vnpay.vn"]', N'["vnpay"]'),
        (N'vneid', N'VNeID', N'["vneid.gov.vn"]', N'["vneid"]'),
        (N'dichvucong', N'Cổng Dịch vụ công Quốc gia', N'["dichvucong.gov.vn"]', N'["dichvucong"]'),
        (N'shopee', N'Shopee', N'["shopee.vn"]', N'["shopee"]'),
        (N'lazada', N'Lazada', N'["lazada.vn"]', N'["lazada"]'),
        (N'tiki', N'Tiki', N'["tiki.vn"]', N'["tiki"]'),
        (N'viettel', N'Viettel', N'["viettel.com.vn","vietteltelecom.vn"]', N'["viettel"]'),
        (N'vnpt', N'VNPT', N'["vnpt.com.vn"]', N'["vnpt"]'),
        (N'mobifone', N'MobiFone', N'["mobifone.vn"]', N'["mobifone"]'),
        (N'ghn', N'Giao Hàng Nhanh', N'["ghn.vn"]', N'["ghn","giaohangnhanh"]'),
        (N'ghtk', N'Giao Hàng Tiết Kiệm', N'["ghtk.vn"]', N'["ghtk","giaohangtietkiem"]'),
        (N'viettelpost', N'Viettel Post', N'["viettelpost.com.vn"]', N'["viettelpost"]'),
        (N'evn', N'EVN', N'["evn.com.vn"]', N'["evn"]'),
        (N'zalo', N'Zalo', N'["zalo.me"]', N'["zalo"]'),
        (N'facebook', N'Facebook', N'["facebook.com"]', N'["facebook"]')
    ) AS seed (id, name, official_domains, keywords)
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.brands AS existing WITH (UPDLOCK, HOLDLOCK)
        WHERE existing.id = seed.id
    );
    SET @brands_inserted = @@ROWCOUNT;

    INSERT INTO dbo.text_rules (id, phrases, message, enabled)
    SELECT seed.id, seed.phrases, seed.message, seed.enabled
    FROM (VALUES
        (N'TEXT_OTP', N'["otp","mật khẩu"]', N'Có nhắc tới mã OTP hoặc mật khẩu.', 1),
        (N'TEXT_TRANSFER', N'["chuyển tiền","chuyển khoản","đặt cọc"]', N'Có yêu cầu liên quan đến chuyển tiền.', 1),
        (N'TEXT_URGENCY', N'["gấp","ngay lập tức","trong 5 phút"]', N'Nội dung có dấu hiệu thúc giục.', 1)
    ) AS seed (id, phrases, message, enabled)
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.text_rules AS existing WITH (UPDLOCK, HOLDLOCK)
        WHERE existing.id = seed.id
    );
    SET @text_rules_inserted = @@ROWCOUNT;

    COMMIT TRANSACTION;

    SELECT @banks_inserted AS banks_inserted, @brands_inserted AS brands_inserted,
           @text_rules_inserted AS text_rules_inserted;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
