import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../../extension/content/autowatchShared.js', import.meta.url), 'utf8'), context);
const { passesLocalFilter } = context.autowatchShared;

test('prize vehicle and deposit requests enter the analysis queue', () => {
  for (const text of [
    'Anh có trúng 1 chiếc SH 350i. Anh cần đặt cọc 30 triệu để hoàn tất thủ tục và ngày mai nhận xe',
    'Anh cần đặt cọc 30 triệu',
    'Bạn được nhận xe miễn phí, hãy đóng phí thủ tục',
    'Ban trung 1 chiec SH, can dat coc 30 trieu de nhan xe',
  ]) assert.equal(passesLocalFilter(text), true, text);
});

test('ordinary introductions and trivial replies retain the existing filter', () => {
  assert.equal(passesLocalFilter('Hello anh, em là nhân viên bên Công Ty Beacon'), false);
  assert.equal(passesLocalFilter('ok'), false);
});
