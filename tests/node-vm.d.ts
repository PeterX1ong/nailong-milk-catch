// 仅声明测试用到的 node:vm 接口, 避免为此引入 @types/node
declare module 'node:vm' {
  export function runInNewContext(code: string, context: object): unknown
}
