import {mount} from './ui.js'
const params=new URLSearchParams(location.search)
const screen=params.get('demo')
const backdrop=Number(params.get('backdrop')??0)
const demo=['roles','battle'].includes(screen)?{screen,role:params.get('role'),backdrop:[0,1,2,3].includes(backdrop)?backdrop:0}:undefined
mount(document.querySelector('main'),'preview',undefined,undefined,undefined,{artPreview:params.get('skin')!=='classic',demo})
