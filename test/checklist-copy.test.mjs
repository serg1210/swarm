import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { projectLayers } from '../site/project-list.mjs';

const page = readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
const handler = page.slice(page.indexOf('const copyResets ='),page.indexOf('function tick(expire'));
const version = state => ({id: 'alpha', title: 'First', done: +(state === 'm'), total: 1,
  tasks:[{state,ref:'core/one',title:'One'}]});

test('expanded versions copy the chosen row and show fresh data', () => {
  const view = state => projectLayers({id:'core', name:'Core', tasks:version(state).tasks, milestones:[
    ...Array.from({length: 4}, (_,i) => ({id:String(i),tasks:[],title:'Other'})),version(state),
  ]}, {active:'Versions', expanded:true});
  assert.match(view('r'), /- \[ \] core\/one — One/);
  assert.match(view('m'), /- \[x\] core\/one — One/);
  assert.equal(view('m').match(/data-copy=/g).length, 1);
});

test('a denied write leaves selectable text, a retry confirms success', async () => {
  let click, selected, written, deny = true;
  const status = {}, text = '## Example\n\n- [ ] core/one — One';
  const code = {textContent:text, hidden:true};
  const button = {textContent:'Copy checklist', dataset:{copy:'target'},
    closest: () => ({querySelector: () => status})};
  const ev = {target: {closest: selector => selector === 'button[data-copy]' ? button : null}};
  vm.runInNewContext(handler, {
    document: {addEventListener: (kind,fn) => { click=fn; }},
    $: id => id === 'target' ? code : undefined,
    navigator:{clipboard:{writeText:async value => { if(deny) throw Error('denied'); written=value; }}},
    getSelection: () => ({selectAllChildren: item => { selected=item; }}),
    clearTimeout(){}, setTimeout(){},
  });
  await click(ev);
  assert.equal(code.hidden,false);
  assert.equal(selected,code);
  assert.match(status.textContent,/copy manually/i);
  assert.equal(button.textContent,'Copy checklist');
  deny = false;
  await click(ev);
  assert.equal(written,text);
  assert.equal(code.hidden,true);
  assert.equal(button.textContent,'Copied');
  assert.equal(status.textContent,'Checklist copied.');
});
