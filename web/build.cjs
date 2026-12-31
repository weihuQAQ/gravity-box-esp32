const fs=require('fs')
const js=require('esbuild').buildSync({entryPoints:['app.js'],bundle:true,write:false,minify:true,legalComments:'inline',target:'es2020'}).outputFiles[0].text
const licenses=['three/LICENSE','planck/LICENSE.txt'].map(s=>fs.readFileSync('node_modules/'+s,'utf8')).join('\n')
fs.writeFileSync(process.argv[2] || '重力方盒.html',fs.readFileSync('index.html','utf8').replace('/*BUNDLE*/',()=>js.replace(/<\/script/ig,'<\\/script'))+'\n<!--\n'+licenses+'\n-->')
