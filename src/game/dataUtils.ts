/**
 * 数据层校验工具：JSON 是唯一内容源，启动时逐字段校验并抛出带路径的错误，
 * 而不是让拼错的字段在运行时静默变成 undefined。
 */

export type DataObj = Record<string, unknown>;

export const isObj = (v: unknown): v is DataObj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function fail(path: string, expected: string): never {
  throw new Error(`[data] ${path} ${expected}`);
}

export function objOf(v: unknown, path: string): DataObj {
  if (!isObj(v)) fail(path, '必须是对象');
  return v;
}

export function strOf(o: DataObj, key: string, path: string): string {
  const v = o[key];
  if (typeof v !== 'string' || v.length === 0) fail(`${path}.${key}`, '必须是非空字符串');
  return v;
}

export function numOf(o: DataObj, key: string, path: string): number {
  const v = o[key];
  if (!isNum(v)) fail(`${path}.${key}`, '必须是有限数字');
  return v;
}

/** 可选数字字段：缺省按 0，词条类数据只填自己用到的字段 */
export function optNumOf(o: DataObj, key: string, path: string): number {
  const v = o[key];
  if (v === undefined) return 0;
  if (!isNum(v)) fail(`${path}.${key}`, '必须是有限数字');
  return v;
}

export function intOf(o: DataObj, key: string, path: string): number {
  const v = numOf(o, key, path);
  if (!Number.isInteger(v) || v < 0) fail(`${path}.${key}`, '必须是非负整数');
  return v;
}

export function listOf<T>(
  v: unknown,
  path: string,
  parse: (item: unknown, p: string) => T
): T[] {
  if (!Array.isArray(v) || v.length === 0) fail(path, '必须是非空数组');
  return v.map((item, i) => parse(item, `${path}[${i}]`));
}

/** 数字数组：逐项校验，长度不足时抛错 */
export function numListOf(v: unknown, path: string, minLength = 1): number[] {
  if (!Array.isArray(v) || v.length < minLength) fail(path, `必须是长度不小于 ${minLength} 的数组`);
  return v.map((item, i) => {
    if (!isNum(item)) fail(`${path}[${i}]`, '必须是有限数字');
    return item;
  });
}
