// Ersetzt die Brücke zur App durch ein leeres „alt“, damit pruefbericht.js in Node läuft
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(
  'export async function resolve(s,c,n){ if(s.endsWith("bruecke.jsx")) return {url:"data:text/javascript,export const alt={}",shortCircuit:true}; return n(s,c); }'));
