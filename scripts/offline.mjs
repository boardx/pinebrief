import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'))
delete config.ai
delete config.vectorize
delete config.routes
delete config.$schema
config.main='../src/index.ts'
config.assets.directory='../public'
mkdirSync('.local',{recursive:true})
writeFileSync('.local/offline.json',JSON.stringify(config,null,2))
