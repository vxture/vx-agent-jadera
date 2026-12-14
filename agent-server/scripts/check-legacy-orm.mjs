import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {repositoryRoot} from './data-model.mjs';

export function parseLegacyOrm(text){
 const models=[],names=[...text.matchAll(/model\s+(\w+)\s*\{/g)].map(m=>m[1]);
 for(const match of text.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)){
  const body=match[2],schema=/@@schema\("([^"]+)"\)/.exec(body)?.[1],table=/@@map\("([^"]+)"\)/.exec(body)?.[1];
  assert(schema&&table,'ORM physical model mapping required');
  const columns=[],keys=[],indexes=[],relations=[];
  for(const line of body.split('\n').map(l=>l.replace(/\/\/.*$/,'').trim()).filter(Boolean)){
   if(line.startsWith('@@')){
    if(/^@@(?:map|schema)\(/.test(line))continue;
    const m=/^@@(unique|index|id)\(\[([^\]]+)\]/.exec(line);assert(m,'Unsupported ORM declaration: '+line);
    const fields=m[2].split(',').map(p=>{const f=/^(\w+)(?:\(sort:\s*(Asc|Desc)\))?$/.exec(p.trim());assert(f,'Unsupported ORM index field');return {name:f[1],desc:f[2]==='Desc'};});
    (m[1]==='index'?indexes:keys).push({kind:m[1],fields});continue;
   }
   const f=/^(\w+)\s+(\w+)(\?|\[\])?\s*(.*)$/.exec(line);assert(f,'Unsupported ORM field');
   const [,property,type,modifier,attrs]=f;
   if(names.includes(type)){
    if(attrs.includes('@relation'))relations.push({property,attrs});
    continue;
   }
   assert(['String','DateTime','Int','BigInt','Boolean','Json','Decimal'].includes(type),'Unsupported ORM type '+type);
   assert(modifier!=='[]','Unsupported scalar array requires explicit checker support');
   const physical=/@map\("([^"]+)"\)/.exec(attrs)?.[1]??property;
   let pgtype;
   if(/@db\.Uuid\b/.test(attrs))pgtype='uuid';
   else if(/@db\.VarChar\((\d+)\)/.test(attrs))pgtype='character varying('+/@db\.VarChar\((\d+)\)/.exec(attrs)[1]+')';
   else if(/@db\.Timestamptz\(/.test(attrs))pgtype='timestamp with time zone';
   else pgtype={String:'text',DateTime:'timestamp(3) without time zone',Int:'integer',BigInt:'bigint',Boolean:'boolean',Json:'jsonb',Decimal:'numeric(65,30)'}[type];
   let defaultValue,clientDefault=false;
   if(/@default\(uuid\(\)\)/.test(attrs))clientDefault=true;
   else if(/@default\(now\(\)\)/.test(attrs))defaultValue='now()';
   else {const d=/@default\(("[^"]*"|true|false|-?\d+)\)/.exec(attrs);if(d)defaultValue=d[1].startsWith('"')?"'"+JSON.parse(d[1])+"'":d[1];else assert(!attrs.includes('@default'),'Unsupported ORM default');}
   const remainder=attrs.replace(/@map\("[^"]+"\)/g,'').replace(/@db\.(?:Uuid|VarChar\(\d+\)|Timestamptz\(\))/g,'').replace(/@default\((?:uuid\(\)|now\(\)|"[^"]*"|true|false|-?\d+)\)/g,'').replace(/@(?:id|unique)\b/g,'').trim();
   assert(!remainder,'Unsupported ORM attributes '+remainder);
   columns.push({property,name:physical,type:pgtype,nullable:modifier==='?',defaultValue,clientDefault});
   if(/@id\b/.test(attrs))keys.push({kind:'id',fields:[{name:property,desc:false}]});
   if(/@unique\b/.test(attrs))keys.push({kind:'unique',fields:[{name:property,desc:false}]});
  }
  models.push({schema,table,columns,keys,indexes,relations});
 }
 assert.equal(models.length,names.length,'Unparsed ORM model');return models;
}
export async function inspectLegacyOrm(client,text=fs.readFileSync(path.join(repositoryRoot,'portals/app/prisma/schema.prisma'),'utf8')){
 const models=parseLegacyOrm(text);let columnCount=0;
 for(const m of models){
  const full=m.schema+'.'+m.table;
  const cols=(await client.query("SELECT a.attname AS name,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull AS notnull,pg_get_expr(d.adbin,d.adrelid) AS def FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=$1::regclass AND a.attnum>0 AND NOT a.attisdropped",[full])).rows;
  const compareNames=(left,right)=>left.localeCompare(right,"en");
  assert.deepEqual(cols.map(c=>c.name).sort(compareNames),m.columns.map(c=>c.name).sort(compareNames),full+' unmapped DDL columns require named review');
  for(const col of m.columns){
   const actual=cols.find(c=>c.name===col.name);assert(actual,full+'.'+col.name+' missing');columnCount++;
   assert.equal(actual.type,col.type,full+'.'+col.name+' type');assert.equal(!actual.notnull,col.nullable,full+'.'+col.name+' nullable');
   if(col.defaultValue!==undefined){
    const normalized=actual.def?.replace(/::(?:character varying|text|bigint|integer)/g,'').replace(/[()\s]/g,'');
    assert.equal(normalized,col.defaultValue.replace(/[()\s]/g,''),full+'.'+col.name+' database default');
   }
  }
  const indexes=(await client.query("SELECT i.indisprimary AS pk,i.indisunique AS uq,pg_get_expr(i.indpred,i.indrelid) AS pred,i.indoption::int[] AS options,ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(num,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.num ORDER BY k.ord) AS cols FROM pg_catalog.pg_index i WHERE i.indrelid=$1::regclass AND i.indisvalid",[full])).rows;
  for(const key of [...m.keys,...m.indexes]){
   const mapped=key.fields.map(f=>m.columns.find(c=>c.property===f.name)?.name);assert(mapped.every(Boolean),'Unknown ORM index property');
   assert(indexes.some(i=>JSON.stringify(i.cols)===JSON.stringify(mapped)&&!i.pred&&(key.kind==='id'?i.pk:key.kind==='unique'?i.uq:true)&&key.fields.every((f,j)=>Boolean(i.options[j]&1)===f.desc)),full+' '+key.kind+' index semantic drift');
  }
  assert.equal(m.relations.length,0,'New ORM relations require explicit FK checking before acceptance');
 }
 return {legacyOrmModels:models.length,legacyOrmColumns:columnCount,clientUuidDefaults:'client generated; DDL UUID defaults retained',ddlOnlyObjects:'Domain model lists each raw-pg table; legacy CHECK/FK/partial indexes are catalog-validated through init/upgrade and actual SQL tests'};
}
