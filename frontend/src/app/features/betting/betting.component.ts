import { CommonModule } from '@angular/common';
import { Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BettingApiService } from './betting-api.service';
import { PaymentMethodsApiService } from '../payment-methods/payment-methods-api.service';
@Component({selector:'app-betting',standalone:true,imports:[CommonModule,FormsModule],templateUrl:'./betting.component.html',styleUrl:'./betting.component.css'})
export class BettingComponent implements OnInit {
 @Input() fanId=0; @Input() admin=false;
 tournaments:any[]=[]; matches:any[]=[]; available:any[]=[]; methods:any[]=[]; bets:any[]=[]; settlements:any[]=[]; notifications:any[]=[]; matchBets:any[]=[]; matchSettlements:any[]=[];
 tournamentId:number|null=null; matchId:number|null=null; selectedMatch:any=null; config:any=null; loading=false; saving=false; error='';message=''; tab:'available'|'history'|'settlements'|'notifications'='available';
 betForm:any={selection:'home',stake:10000,paymentMethodId:null}; configForm:any={homeOdd:1.8,drawOdd:3.2,awayOdd:2.1,minStake:1000,maxStake:5000000,status:'open'};
 constructor(private api:BettingApiService,private paymentApi:PaymentMethodsApiService){}
 get unreadNotificationCount(){return this.notifications.filter(n=>!n.readAt).length;}
 ngOnInit(){ if(this.admin)this.loadAdmin();else this.loadFan(); }
 loadFan(){if(!this.fanId){this.error='No fue posible identificar al aficionado autenticado.';return;}this.loading=true;this.paymentApi.list(this.fanId,'active').subscribe({next:m=>{this.methods=(m??[]).filter(x=>!x.expired);this.betForm.paymentMethodId=this.methods.find(x=>x.isDefault)?.id??this.methods[0]?.id??null;},error:e=>this.fail(e)});this.api.availableMatches().subscribe({next:r=>{this.available=r??[];this.loading=false;},error:e=>this.fail(e)});this.loadMyHistory();this.loadNotifications(); }
 loadMyHistory(){this.api.myBets(this.fanId).subscribe({next:r=>this.bets=r??[],error:e=>this.fail(e)});this.api.mySettlements(this.fanId).subscribe({next:r=>this.settlements=r??[],error:e=>this.fail(e)});}
 loadNotifications(){this.api.notifications(this.fanId).subscribe({next:r=>this.notifications=r??[],error:e=>this.fail(e)});}
 markNotificationRead(notification:any){this.api.markNotificationRead(this.fanId,notification.id).subscribe({next:updated=>{notification.readAt=updated.readAt;},error:e=>this.fail(e)});}
 loadAdmin(){this.loading=true;this.api.tournaments().subscribe({next:r=>{this.tournaments=r??[];this.loading=false;},error:e=>this.fail(e)});}
 onTournamentChange(){this.matches=[];this.matchId=null;this.selectedMatch=null;this.config=null;this.matchBets=[];this.matchSettlements=[];if(this.tournamentId)this.api.matches(this.tournamentId).subscribe({next:r=>this.matches=r??[],error:e=>this.fail(e)});}
 selectAdminMatch(){if(!this.matchId)return;this.selectedMatch=this.matches.find(m=>m.id===this.matchId);this.config=null;this.api.matchBetting(this.matchId).subscribe({next:c=>{this.config=c;this.configForm={homeOdd:c.homeOdd,drawOdd:c.drawOdd,awayOdd:c.awayOdd,minStake:c.minStake,maxStake:c.maxStake,status:c.status};},error:e=>{if(e?.status===404){this.configForm={homeOdd:1.8,drawOdd:3.2,awayOdd:2.1,minStake:1000,maxStake:5000000,status:'open'};return;}this.fail(e);}});this.loadMatchAdminData();}
 loadMatchAdminData(){if(!this.matchId)return;this.api.matchBets(this.matchId).subscribe({next:r=>this.matchBets=r??[],error:e=>this.fail(e)});this.api.matchSettlements(this.matchId).subscribe({next:r=>this.matchSettlements=r??[],error:e=>this.fail(e)});}
 saveConfig(){if(!this.matchId)return;this.saving=true;this.error='';const wasConfigured=!!this.config;const req=wasConfigured?this.api.updateConfig(this.matchId,this.configForm):this.api.enable(this.matchId,this.configForm);req.subscribe({next:c=>{this.config=c;this.saving=false;this.message=wasConfigured?'Configuración de apuestas guardada.':'Apuestas habilitadas para el partido.';this.loadMatchAdminData();},error:e=>this.fail(e)});}
 chooseMatch(m:any){this.selectedMatch=m;this.betForm={selection:'home',stake:m.minStake??1000,paymentMethodId:this.methods.find(x=>x.isDefault)?.id??this.methods[0]?.id??null};this.tab='available';}
 oddFor(selection:string){if(!this.selectedMatch)return 0;return this.selectedMatch.odds?.[selection]??0;}
 potential(){return Number(this.betForm.stake||0)*this.oddFor(this.betForm.selection);}
 placeBet(){if(!this.selectedMatch||!this.fanId)return;this.error='';this.saving=true;this.api.createBet(this.fanId,{matchId:this.selectedMatch.matchId,selection:this.betForm.selection,stake:Number(this.betForm.stake),paymentMethodId:Number(this.betForm.paymentMethodId)}).subscribe({next:()=>{this.saving=false;this.message='Apuesta registrada. El aviso quedó guardado en tus notificaciones.';this.selectedMatch=null;this.loadFan();},error:e=>this.fail(e)});}
 cancelBet(b:any){if(!confirm('¿Cancelar esta apuesta? Solo es posible antes del inicio del partido.'))return;this.api.cancel(this.fanId,b.id).subscribe({next:()=>{this.message='Apuesta cancelada. La liquidación registra la devolución correspondiente.';this.loadMyHistory();},error:e=>this.fail(e)});}
 settleMatch(){if(!this.matchId||!confirm('¿Ejecutar la liquidación de las apuestas pendientes de este partido?'))return;this.saving=true;this.api.settle(this.matchId).subscribe({next:r=>{this.saving=false;this.message=`Liquidación procesada: ${r.settled??0} nuevas, ${r.alreadySettled??0} ya liquidadas.`;this.loadMatchAdminData();},error:e=>this.fail(e)});}
 selectionLabel(v:string){return v==='home'?'Victoria local':v==='draw'?'Empate':'Victoria visitante';}
 statusLabel(v:string){return ({pending:'Pendiente',won:'Ganada',lost:'Perdida',void:'Anulada'} as any)[v]??v;}
 private fail(e:any){const m=e?.error?.message;this.error=Array.isArray(m)?m.join(' · '):typeof m==='string'?m:'No se pudo completar la operación. Verifica el estado del partido, los datos y los permisos.';this.loading=false;this.saving=false;}
}
