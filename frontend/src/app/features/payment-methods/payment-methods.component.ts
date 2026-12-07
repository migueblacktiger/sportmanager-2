import { CommonModule } from '@angular/common';
import { Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PaymentMethodsApiService } from './payment-methods-api.service';
@Component({ selector:'app-payment-methods', standalone:true, imports:[CommonModule,FormsModule], templateUrl:'./payment-methods.component.html', styleUrl:'./payment-methods.component.css' })
export class PaymentMethodsComponent implements OnInit {
  @Input() fanId = 0; methods:any[]=[]; loading=false; saving=false; error=''; message=''; showForm=false; editing:any=null;
  form:any={type:'credit_card',alias:'',holderName:'',brand:'visa',lastDigits:'',expirationMonth:1,expirationYear:new Date().getFullYear()+1,bankName:'',accountType:'savings',walletProvider:'',phoneNumber:'',isDefault:false};
  constructor(private api:PaymentMethodsApiService){}
  ngOnInit(){this.load();}
  load(){if(!this.fanId){this.error='No fue posible identificar al aficionado autenticado.';return;}this.loading=true;this.api.list(this.fanId).subscribe({next:r=>{this.methods=r??[];this.loading=false;},error:e=>this.fail(e)});}
  openNew(){this.editing=null;this.form={type:'credit_card',alias:'',holderName:'',brand:'visa',lastDigits:'',expirationMonth:1,expirationYear:new Date().getFullYear()+1,bankName:'',accountType:'savings',walletProvider:'',phoneNumber:'',isDefault:false};this.error='';this.showForm=true;}
  edit(m:any){this.editing=m;this.form={alias:m.alias??'',holderName:m.holderName,expirationMonth:m.expirationMonth??1,expirationYear:m.expirationYear??new Date().getFullYear()+1,accountType:m.accountType??'savings',isDefault:m.isDefault};this.error='';this.showForm=true;}
  save(){if(!this.fanId||this.saving)return;this.error='';const body:any={...this.form};if(!String(body.alias??'').trim()){if(this.editing)body.alias=null;else delete body.alias;}if(this.editing){delete body.type;delete body.brand;delete body.lastDigits;delete body.bankName;delete body.walletProvider;delete body.phoneNumber;delete body.expirationMonth;delete body.expirationYear;if(this.editing.type==='credit_card'||this.editing.type==='debit_card'){body.expirationMonth=this.form.expirationMonth;body.expirationYear=this.form.expirationYear;}if(this.editing.type==='bank_account')body.accountType=this.form.accountType;}else{if(this.form.type==='credit_card'||this.form.type==='debit_card'){delete body.bankName;delete body.accountType;delete body.walletProvider;delete body.phoneNumber;}else if(this.form.type==='bank_account'){delete body.brand;delete body.expirationMonth;delete body.expirationYear;delete body.walletProvider;delete body.phoneNumber;}else{delete body.brand;delete body.lastDigits;delete body.expirationMonth;delete body.expirationYear;delete body.bankName;delete body.accountType;}}
    this.saving=true;const req=this.editing?this.api.update(this.fanId,this.editing.id,body):this.api.create(this.fanId,body);req.subscribe({next:()=>{this.saving=false;this.showForm=false;this.message=this.editing?'Método actualizado.':'Método registrado.';this.load();},error:e=>this.fail(e)});}
  deactivate(m:any){if(!confirm(`¿Desactivar ${m.displayName}? El registro se conservará para las operaciones anteriores.`))return;this.api.deactivate(this.fanId,m.id).subscribe({next:()=>{this.message='Método desactivado.';this.load();},error:e=>this.fail(e)});}
  private fail(e:any){const m=e?.error?.message;this.error=Array.isArray(m)?m.join(' · '):typeof m==='string'?m:'No se pudo completar la operación. Verifica los datos y los permisos.';this.loading=false;this.saving=false;}
}
