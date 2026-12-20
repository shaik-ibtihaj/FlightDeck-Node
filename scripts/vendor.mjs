import {mkdirSync,copyFileSync} from 'node:fs';
mkdirSync('public/vendor',{recursive:true});
for(const name of ['d3-path','d3-shape']){
 copyFileSync(`node_modules/${name}/dist/${name}.min.js`,`public/vendor/${name}.min.js`);
 copyFileSync(`node_modules/${name}/LICENSE`,`public/vendor/${name}-LICENSE.txt`);
}
