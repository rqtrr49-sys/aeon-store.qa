
let cart=JSON.parse(localStorage.getItem("cart")||"[]");
function saveCart(){localStorage.setItem("cart",JSON.stringify(cart));updateCartCount()}
function updateCartCount(){let el=document.getElementById("cartCount");if(el)el.textContent=cart.length}
function addToCart(p){cart.push(p);saveCart();openCart()}
function openCart(){renderCart();document.getElementById("cartModal").style.display="flex"}
function closeCart(){document.getElementById("cartModal").style.display="none"}
function removeItem(i){cart.splice(i,1);saveCart();renderCart()}
function getTotal(){return cart.reduce((s,p)=>s+Number(p.price||0),0)}
function renderCart(){let box=document.getElementById("cartItems"),total=getTotal();box.innerHTML=cart.length?cart.map((p,i)=>`<div class="cartItem"><span>${p.name}</span><b>$${Number(p.price).toFixed(2)}</b><button onclick="removeItem(${i})">حذف</button></div>`).join(""):"<p>السلة فارغة</p>";document.getElementById("cartTotal").textContent=total.toFixed(2)}
async function createServerOrder(){let res=await fetch("/api/create-paypal-order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:cart})});let data=await res.json();if(!res.ok)throw new Error(data.error||"PayPal error");return data.id}
async function captureServerOrder(orderId){let username=document.getElementById("customerName").value,discord=document.getElementById("discordName").value,note=document.getElementById("orderNote").value;let res=await fetch("/api/capture-paypal-order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({orderId,username,discord,note,items:cart})});let data=await res.json();if(!res.ok)throw new Error(data.error||"Capture failed");return data}
function initPayPal(){if(!window.paypal)return;paypal.Buttons({style:{layout:"vertical",color:"blue",shape:"rect",label:"paypal"},createOrder:async()=>{if(!cart.length){alert("السلة فارغة");throw new Error("empty")}return await createServerOrder()},onApprove:async(data)=>{try{let result=await captureServerOrder(data.orderID);alert("تم الدفع بنجاح. رقم الطلب: "+result.orderId);cart=[];saveCart();closeCart()}catch(e){alert("صار خطأ بعد الدفع: "+e.message)}},onError:(e)=>{console.error(e);alert("حدث خطأ في PayPal")}}).render("#paypal-button-container")}
updateCartCount();setTimeout(initPayPal,500);
