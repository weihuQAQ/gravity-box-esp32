import {readFileSync,writeFileSync} from 'node:fs';
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const app=['physics.js','render.js','app.js'].map(read).join('\n');
new Function(app);
writeFileSync(process.argv[2] || '果冻球.html',read('index.html').replace('/*APP*/',()=>app));
