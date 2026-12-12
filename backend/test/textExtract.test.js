import assert from "node:assert/strict";
import test from "node:test";
import { extractPaymentReferences, extractPhonesAndAccounts } from "../src/utils/textExtract.js";

test("formatted bank accounts are normalized without absorbing other numbers", () => {
  for (const text of ["STK: 1234 5678 9012", "STK: 1234-5678-9012"]) {
    assert.deepEqual(extractPhonesAndAccounts(text), { phones: [], accounts: ["123456789012"] });
  }
  assert.deepEqual(extractPhonesAndAccounts("STK: 123456789012. SĐT: 0912345678"), {
    accounts: ["123456789012"], phones: ["0912345678"],
  });
  assert.deepEqual(extractPhonesAndAccounts("STK: 123456789012, 0912345678"), {
    accounts: ["123456789012"], phones: ["0912345678"],
  });
  assert.deepEqual(extractPhonesAndAccounts("STK: 123456789012 0912345678"), {
    accounts: ["123456789012"], phones: ["0912345678"],
  });
  assert.deepEqual(extractPhonesAndAccounts("STK: 1234567890123456789012345"), { accounts: [], phones: [] });
});

test("visible payment references retain amounts and explicit account suffixes", () => {
  assert.deepEqual(extractPaymentReferences("Đối chiếu yêu cầu: 10.000 VND • tài khoản đuôi 9012"), {
    amounts: [10000], accounts: [], accountLast4: ["9012"],
  });
  assert.deepEqual(extractPaymentReferences("STK 1234-5678-9012, số tiền 1,5 triệu đồng"), {
    amounts: [1500000], accounts: ["123456789012"], accountLast4: [],
  });
  assert.deepEqual(extractPaymentReferences("Giá 100k, phí 10k, tài khoản kết thúc bằng 9012"), {
    amounts: [100000, 10000], accounts: [], accountLast4: ["9012"],
  });
});
