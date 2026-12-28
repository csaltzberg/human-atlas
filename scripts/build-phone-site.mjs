// Run after vite build. Keep ordinary static deployments local-only.
import {rmSync,cpSync,mkdirSync,readFileSync,writeFileSync,readdirSync,copyFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const out='phone-dist';
rmSync(out,{recursive:true,force:true});
const hash=createHash('sha256');
for(const file of readdirSync('dist',{recursive:true,withFileTypes:true})
  .filter(f=>f.isFile()).map(f=>f.parentPath+'/'+f.name).sort()) {
  hash.update(file).update(readFileSync(file));
}
const build=hash.digest('hex').slice(0,12);
const html=readFileSync('dist/index.html','utf8').replace('</head>',
  '<meta name="atlas-history" content="'+build+'"></head>');
mkdirSync(out+'/server',{recursive:true});
cpSync('dist',out+'/client',{recursive:true});
copyFileSync('LICENSE',out+'/client/LICENSE');
writeFileSync(out+'/client/index.html',html);
writeFileSync(out+'/server/index.js',readFileSync('history/worker.mjs','utf8')
  .replace("'__ATLAS_HTML__'",()=>JSON.stringify(html)));
console.log('Phone build',build);
