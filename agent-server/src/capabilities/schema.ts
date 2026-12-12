import { CloudError } from "../errors.js";
import { object } from "../platform/http.js";
/** Fail-closed supported JSON Schema subset. Unsupported contracts are not approximated. */
export function conforms(value:unknown,raw:unknown,depth=0):boolean{
  if(depth>16)throw new CloudError("CAPABILITY_PROTOCOL");
  const schema=object(raw),allowed=["type","properties","required","additionalProperties","items","maxItems","enum","description","title","maxLength"];
  if(Object.keys(schema).some(k=>!allowed.includes(k)))throw new CloudError("CAPABILITY_UNAVAILABLE");
  if(schema.additionalProperties!==undefined&&typeof schema.additionalProperties!=="boolean")throw new CloudError("CAPABILITY_UNAVAILABLE");
  if(schema.enum!==undefined&&(!Array.isArray(schema.enum)||!schema.enum.some(v=>JSON.stringify(v)===JSON.stringify(value))))return false;
  if(schema.type==="string")return typeof value==="string"&&(schema.maxLength===undefined||value.length<=Number(schema.maxLength));
  if(schema.type==="integer")return Number.isSafeInteger(value);
  if(schema.type==="number")return typeof value==="number"&&Number.isFinite(value);
  if(schema.type==="boolean")return typeof value==="boolean";
  if(schema.type==="null")return value===null;
  if(schema.type==="array")return Array.isArray(value)&&value.length<=Math.min(Number(schema.maxItems??100),100)&&value.every(v=>conforms(v,schema.items,depth+1));
  if(schema.type!=="object")throw new CloudError("CAPABILITY_UNAVAILABLE");
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const properties=schema.properties===undefined?{}:object(schema.properties),fields=Object.keys(value),required=schema.required??[];
  if(!Array.isArray(required)||required.some(k=>typeof k!=="string"||!fields.includes(k)))return false;
  return fields.every(k=>Object.hasOwn(properties,k)?conforms((value as Record<string,unknown>)[k],properties[k],depth+1):schema.additionalProperties!==false);
}
