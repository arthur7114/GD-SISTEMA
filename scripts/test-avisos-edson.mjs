import assert from 'node:assert/strict'
import { contato, preparar } from './n8n/avisos-edson.mjs'
const link = id => 'abrir/' + id
assert.equal(contato({frente:'igreen',telefone:'+5585900000000',id:21}, link), '(85) 90000-0000 · abrir/21')
assert.equal(contato({telefone:'5530000000',conversation_id:9}, link), '(55) 3000-0000')
assert.equal(contato({telefone:'+351210000000'}, link), '+351210000000')
assert.equal(contato({conversation_id:null,id:13}, link), 'Telefone indisponível')
assert.throws(() => preparar({active:true, versionId:'rascunho', activeVersionId:'2183061f'}))
assert.equal(contato({frente:'gd',telefone:'+5585900000000',id:21}, link), '(85) 90000-0000')
