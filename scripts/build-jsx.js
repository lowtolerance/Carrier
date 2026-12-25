// src/app.js is generated from src/app.jsx and committed, so running Carrier
// needs no compiler. --check fails if the two have drifted apart.
import {readFileSync,writeFileSync} from 'node:fs';
import ts from 'typescript';

const input = new URL('../src/app.jsx',import.meta.url), output = new URL('../src/app.js',import.meta.url);
const {outputText,diagnostics} = ts.transpileModule(readFileSync(input,'utf8'),{fileName:'app.jsx',reportDiagnostics:true,compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,jsxImportSource:'@lowtolerance/taf',newLine:ts.NewLineKind.LineFeed,
}});
if (diagnostics.length) throw new Error(diagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,'\n')).join('\n'));
const code = '// Generated from app.jsx with npm run build.\n'+outputText;
if (!process.argv.includes('--check')) writeFileSync(output,code);
else if (readFileSync(output,'utf8').replaceAll('\r\n','\n') !== code) throw new Error('src/app.js is out of date. Run npm run build.');
