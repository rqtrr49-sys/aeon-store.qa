
const express=require("express"),fs=require("fs"),path=require("path");
const {Client,GatewayIntentBits,REST,Routes,SlashCommandBuilder,PermissionFlagsBits,EmbedBuilder}=require("discord.js");
require("dotenv").config();
const app=express();
app.use(express.urlencoded({extended:true,limit:"10mb"}));app.use(express.json({limit:"10mb"}));app.use(express.static("public"));app.set("view engine","ejs");
const DATA_DIR=path.join(__dirname,"data"),PRODUCTS_FILE=path.join(DATA_DIR,"products.json"),ORDERS_FILE=path.join(DATA_DIR,"orders.json"),CONFIG_FILE=path.join(DATA_DIR,"config.json");
if(!fs.existsSync(DATA_DIR))fs.mkdirSync(DATA_DIR);
if(!fs.existsSync(PRODUCTS_FILE))fs.writeFileSync(PRODUCTS_FILE,"[]");
if(!fs.existsSync(ORDERS_FILE))fs.writeFileSync(ORDERS_FILE,"[]");
if(!fs.existsSync(CONFIG_FILE))fs.writeFileSync(CONFIG_FILE,JSON.stringify({logChannelId:null},null,2));
const r=f=>JSON.parse(fs.readFileSync(f,"utf8")),w=(f,d)=>fs.writeFileSync(f,JSON.stringify(d,null,2));
const products=()=>r(PRODUCTS_FILE),saveProducts=d=>w(PRODUCTS_FILE,d),orders=()=>r(ORDERS_FILE),saveOrders=d=>w(ORDERS_FILE,d);
function finalPrice(p){let price=Number(p.price||0),disc=Number(p.discount||0);return Math.max(0,price-(price*disc/100)).toFixed(2)}
function totalFromItems(items){let ps=products(),t=0;(items||[]).forEach(i=>{let p=ps.find(x=>String(x.id)===String(i.id));if(p)t+=Number(finalPrice(p))});return Number(t.toFixed(2))}
function ppBase(){return process.env.PAYPAL_MODE==="live"?"https://api-m.paypal.com":"https://api-m.sandbox.paypal.com"}
async function ppToken(){let auth=Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_SECRET}`).toString("base64");let res=await fetch(`${ppBase()}/v1/oauth2/token`,{method:"POST",headers:{Authorization:`Basic ${auth}`,"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials"});let data=await res.json();if(!res.ok)throw new Error(JSON.stringify(data));return data.access_token}

app.get("/",(req,res)=>res.render("index",{storeName:process.env.STORE_NAME||"AEON STORE",products:products(),finalPrice,paypalClientId:process.env.PAYPAL_CLIENT_ID||"",discordInvite:process.env.DISCORD_INVITE||"#"}));

app.post("/api/create-paypal-order",async(req,res)=>{try{let total=totalFromItems(req.body.items);if(total<=0)return res.status(400).json({error:"السلة فارغة"});let token=await ppToken();let out=await fetch(`${ppBase()}/v2/checkout/orders`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({intent:"CAPTURE",purchase_units:[{amount:{currency_code:"USD",value:total.toFixed(2)},description:`${process.env.STORE_NAME||"AEON STORE"} Order`}]})});let data=await out.json();if(!out.ok)return res.status(500).json(data);res.json({id:data.id})}catch(e){console.error(e);res.status(500).json({error:e.message})}});

app.post("/api/capture-paypal-order",async(req,res)=>{try{let token=await ppToken();let out=await fetch(`${ppBase()}/v2/checkout/orders/${req.body.orderId}/capture`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`}});let data=await out.json();if(!out.ok)return res.status(500).json(data);let total=totalFromItems(req.body.items),ps=products();let order={id:Date.now().toString(),paypalOrderId:req.body.orderId,username:req.body.username||"Unknown",discord:req.body.discord||"Not provided",items:req.body.items||[],total:total.toFixed(2),status:"paid",createdAt:new Date().toISOString()};let all=orders();all.push(order);saveOrders(all);let list=(order.items||[]).map(i=>{let p=ps.find(x=>String(x.id)===String(i.id));return p?`• ${p.name} - $${finalPrice(p)}`:"• Unknown"}).join("\n");await sendLog(`✅ **تم دفع طلب جديد**\n**Order ID:** ${order.id}\n**PayPal ID:** ${order.paypalOrderId}\n**Customer:** ${order.username}\n**Discord:** ${order.discord}\n**Total:** $${order.total}\n\n**Products:**\n${list}\n\nافتح تكت للعميل وسلمه الطلب.`);res.json({ok:true,orderId:order.id})}catch(e){console.error(e);res.status(500).json({error:e.message})}});

const client=new Client({intents:[GatewayIntentBits.Guilds]});
const commands=[
new SlashCommandBuilder().setName("ping").setDescription("Check bot status"),
new SlashCommandBuilder().setName("add-product").setDescription("Add product").setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addStringOption(o=>o.setName("name").setDescription("name").setRequired(true)).addNumberOption(o=>o.setName("price").setDescription("USD price").setRequired(true)).addStringOption(o=>o.setName("description").setDescription("description").setRequired(true)).addIntegerOption(o=>o.setName("stock").setDescription("stock").setRequired(true)).addStringOption(o=>o.setName("image").setDescription("image URL").setRequired(false)),
new SlashCommandBuilder().setName("remove-product").setDescription("Remove product").setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addStringOption(o=>o.setName("name").setDescription("name").setRequired(true)),
new SlashCommandBuilder().setName("discount").setDescription("Set discount").setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addStringOption(o=>o.setName("name").setDescription("name").setRequired(true)).addIntegerOption(o=>o.setName("percent").setDescription("percent").setRequired(true)),
new SlashCommandBuilder().setName("stock").setDescription("Change stock").setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addStringOption(o=>o.setName("name").setDescription("name").setRequired(true)).addIntegerOption(o=>o.setName("amount").setDescription("amount").setRequired(true)),
new SlashCommandBuilder().setName("list-products").setDescription("Show products"),
new SlashCommandBuilder().setName("set-channel").setDescription("Set log channel").setDefaultMemberPermissions(PermissionFlagsBits.Administrator).addChannelOption(o=>o.setName("channel").setDescription("channel").setRequired(true)),
new SlashCommandBuilder().setName("store-link").setDescription("Store link"),
new SlashCommandBuilder().setName("orders").setDescription("Recent orders").setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
].map(c=>c.toJSON());
async function deployCommands(){if(!process.env.DISCORD_TOKEN||!process.env.CLIENT_ID)return console.log("Missing token/client id");let rest=new REST({version:"10"}).setToken(process.env.DISCORD_TOKEN);if(process.env.GUILD_ID){await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID,process.env.GUILD_ID),{body:commands});console.log("Guild slash commands deployed")}else{await rest.put(Routes.applicationCommands(process.env.CLIENT_ID),{body:commands});console.log("Global slash commands deployed")}}
async function sendLog(msg){let id=process.env.LOG_CHANNEL_ID; if(!id)return; let ch=await client.channels.fetch(id).catch(()=>null); if(ch)ch.send(msg)}
client.once("ready",async()=>{console.log(`${client.user.tag} online`);await deployCommands().catch(console.error)});
client.on("interactionCreate",async i=>{if(!i.isChatInputCommand())return;let ps=products();
if(i.commandName==="ping")return i.reply({content:"✅ Bot is online",ephemeral:true});
if(i.commandName==="store-link")return i.reply(`🌐 ${process.env.STORE_URL||"ضع STORE_URL في Variables"}`);
if(i.commandName==="add-product"){let name=i.options.getString("name"),price=i.options.getNumber("price"),description=i.options.getString("description"),stock=i.options.getInteger("stock"),image=i.options.getString("image")||"";if(ps.find(p=>p.name.toLowerCase()===name.toLowerCase()))return i.reply({content:"❌ المنتج موجود",ephemeral:true});ps.push({id:Date.now().toString(),name,price,description,stock,discount:0,image});saveProducts(ps);await sendLog(`🟢 تم إضافة منتج: **${name}** | $${price}`);return i.reply(`✅ تم إضافة **${name}**`) }
if(i.commandName==="remove-product"){let name=i.options.getString("name"),idx=ps.findIndex(p=>p.name.toLowerCase()===name.toLowerCase());if(idx<0)return i.reply({content:"❌ غير موجود",ephemeral:true});let rm=ps.splice(idx,1)[0];saveProducts(ps);return i.reply(`✅ حذف ${rm.name}`)}
if(i.commandName==="discount"){let p=ps.find(x=>x.name.toLowerCase()===i.options.getString("name").toLowerCase());if(!p)return i.reply({content:"❌ غير موجود",ephemeral:true});p.discount=Math.max(0,Math.min(100,i.options.getInteger("percent")));saveProducts(ps);return i.reply(`✅ خصم ${p.discount}%`)}
if(i.commandName==="stock"){let p=ps.find(x=>x.name.toLowerCase()===i.options.getString("name").toLowerCase());if(!p)return i.reply({content:"❌ غير موجود",ephemeral:true});p.stock=Math.max(0,i.options.getInteger("amount"));saveProducts(ps);return i.reply(`✅ المخزون ${p.stock}`)}
if(i.commandName==="list-products"){if(!ps.length)return i.reply("لا يوجد منتجات");let e=new EmbedBuilder().setTitle("Products").setColor("#8b5cf6");ps.slice(0,20).forEach(p=>e.addFields({name:p.name,value:`$${p.price} | ${p.discount}% | stock ${p.stock}`}));return i.reply({embeds:[e]})}
if(i.commandName==="set-channel"){process.env.LOG_CHANNEL_ID=i.options.getChannel("channel").id;return i.reply("✅ تم تحديد الروم")}
if(i.commandName==="orders"){let all=orders().slice(-10).reverse();if(!all.length)return i.reply({content:"لا يوجد طلبات",ephemeral:true});let e=new EmbedBuilder().setTitle("Orders").setColor("#22c55e");all.forEach(o=>e.addFields({name:o.id,value:`${o.discord} | $${o.total} | ${o.status}`}));return i.reply({embeds:[e],ephemeral:true})}});
const PORT=process.env.PORT||3000;app.listen(PORT,"0.0.0.0",()=>console.log(`Website running on port ${PORT}`));
if(process.env.DISCORD_TOKEN)client.login(process.env.DISCORD_TOKEN).catch(console.error);
