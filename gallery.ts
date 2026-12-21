import floral from '@/assets/floral.asset.json';
import tiger from '@/assets/tiger.asset.json';
import dragon from '@/assets/dragon.asset.json';
import fine from '@/assets/fine-line.asset.json';
import botanical from '@/assets/botanical.asset.json';
import ornamental from '@/assets/ornamental.asset.json';
import cat from '@/assets/cat.asset.json';
import eyes from '@/assets/eyes.asset.json';
export const gallery = [
 {src: floral.url, title:'Botânica em preto', category:'Botânico'},
 {src: tiger.url, title:'Força e expressão', category:'Blackwork'},
 {src: fine.url, title:'Delicadeza em cada linha', category:'Fine line'},
 {src: dragon.url, title:'Dragão ornamental', category:'Blackwork'},
 {src: botanical.url, title:'Flores e movimento', category:'Botânico'},
 {src: ornamental.url, title:'Traços em movimento', category:'Blackwork'},
 {src: cat.url, title:'Uma memória na pele', category:'Fine line'},
 {src: eyes.url, title:'Olhares e formas', category:'Blackwork'},
];
export const categories = ['Todos', 'Fine line', 'Blackwork', 'Botânico'];
export function pageHead(title: string, description: string) { return { meta: [{title}, {name:'description',content:description},{property:'og:title',content:title},{property:'og:description',content:description},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}] }; }
