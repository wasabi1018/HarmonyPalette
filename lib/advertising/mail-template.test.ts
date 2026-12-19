import assert from "node:assert/strict";
import test from "node:test";
import { confirmedBankFields, customerMail } from "./mail-template";

test("customer email escapes all supplied content and renders metrics and signature", () => {
  const html = customerMail("広告レポート", "<script>会社</script> 御中", "いつもありがとうございます。", [["契約番号", 12]], {
    metrics: [["表示回数", "100回"], ["クリック数", "3回"], ["クリック率（CTR）", "3.00%"]],
    sections: [{ title: "掲載場所", fields: [["トップ", "<img onerror=alert(1)>"]] }],
  });
  assert.match(html, /&lt;script&gt;会社/);
  assert.doesNotMatch(html, /<script>|<img/);
  assert.match(html, /3\.00%/);
  assert.match(html, /Harmony Palette 運営/);
});

test("bank details require confirmation and all five account fields", () => {
  const issuer = { confirmed: true, bank: "テスト銀行", branch: "本店", accountType: "普通", account: "000001", accountName: "テスト" };
  assert.equal(confirmedBankFields(issuer)?.length, 5);
  assert.equal(confirmedBankFields({ ...issuer, confirmed: false }), null);
  assert.equal(confirmedBankFields({ ...issuer, account: "" }), null);
});
