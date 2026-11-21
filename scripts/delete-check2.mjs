import { chromium } from 'playwright-core'
const b=await chromium.connectOverCDP('http://127.0.0.1:9345'); const p=b.contexts()[0].pages()[0];
const r=await p.evaluate(()=>window.trove.deletePaths(['D:\\04_AISpace\\02_WinExeApp\\01_FileExplorer\\.trove-delete-test']));
console.log(JSON.stringify(r)); await b.close();
