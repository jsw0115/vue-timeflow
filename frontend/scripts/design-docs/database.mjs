import {readFileSync,readdirSync} from 'node:fs'
import path from 'node:path'
import {splitTop} from './current.mjs'
export function generateDatabase(root,output) {
  const sql=readFileSync(path.join(root,'backend/src/main/resources/db/migration/V1__initial_schema.sql'),'utf8')
  const tables=[...sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?TABLE\s+`?(\w+)`?\s*\(([\s\S]*?)\)\s*ENGINE/gi)].map(([,name,body])=>{
    const parts=splitTop(body),columns=[],constraints=[]
    for(const part of parts) {
      if(/^(PRIMARY|UNIQUE|KEY|CONSTRAINT|CHECK|FOREIGN)/i.test(part)){constraints.push(part.replace(/\s+/g,' '));continue}
      const m=part.match(/^`?(\w+)`?\s+([A-Z]+(?:\(\d+(?:,\d+)?\))?)([\s\S]*)$/i)
      if(!m)throw Error('Unparsed SQL column '+name+': '+part)
      columns.push({name:m[1],type:m[2],nullable:!/NOT NULL/i.test(m[3]),default:m[3].match(/DEFAULT\s+('[^']*'|\S+)/i)?.[1]??'명시 없음',auto:/AUTO_INCREMENT/i.test(m[3])})
    }
    const pk=constraints.find(x=>x.startsWith('PRIMARY KEY'))??''
    const foreignKeys=constraints.filter(x=>x.startsWith('CONSTRAINT')).map(x=>{const m=x.match(/CONSTRAINT (\w+) FOREIGN KEY \(([^)]+)\) REFERENCES (\w+) \(([^)]+)\)(.*)/i);if(!m)throw Error('Unknown constraint '+x);return {name:m[1],columns:m[2],target:m[3],targetColumns:m[4],onDelete:m[5].match(/ON DELETE (CASCADE|SET NULL|RESTRICT)/)?.[1]??'RESTRICT (기본)'}})
    return {name,columns,constraints,pk,foreignKeys}
  })
  const names=new Set(tables.map(t=>t.name)),missing=tables.flatMap(t=>t.foreignKeys.filter(f=>!names.has(f.target)).map(f=>({table:t.name,...f})))
  const entityFiles=[]
  function scan(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory())scan(file);else if(e.name.endsWith('Entity.java'))entityFiles.push(file)}}
  scan(path.join(root,'backend/src/main/java'))
  const entities=entityFiles.map(file=>({file:path.relative(root,file).replaceAll('\\','/'),table:readFileSync(file,'utf8').match(/@Table\(name\s*=\s*"([^"]+)"\)/)?.[1]})).filter(x=>x.table)
  output('docs/design/current-schema.json',JSON.stringify({tables,unresolvedForeignKeys:missing,entities},null,2))
}
