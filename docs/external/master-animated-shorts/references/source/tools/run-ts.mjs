// Local, dependency-free TS runner for restricted/offline review machines.
import {registerHooks} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';
registerHooks({
 resolve(spec,ctx,next){
  if(spec.startsWith('.')&&ctx.parentURL){const base=new URL(spec,ctx.parentURL);for(const ext of ['.ts','.tsx','.json'])if(existsSync(fileURLToPath(base)+ext))return {url:base.href+ext,shortCircuit:true};}
  return next(spec,ctx);
 },
 load(url,ctx,next){
  if(/\.(ts|tsx)$/.test(url))return {format:'module',source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText,shortCircuit:true};
  if(url.endsWith('.json'))return {format:'module',source:'export default '+readFileSync(new URL(url),'utf8'),shortCircuit:true};
  return next(url,ctx);
 }
});
await import(pathToFileURL(path.resolve(process.argv[2])).href);
