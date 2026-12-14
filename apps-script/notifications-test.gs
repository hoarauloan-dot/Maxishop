// MAXI SHOP — file d'envoi de TEST uniquement.
// À ajouter au projet existant après validation par le propriétaire.
// Ne jamais copier le secret dans le code : utilise les Script Properties existantes.
const MAXI_QUEUE_URL = 'https://ybfuprezzfdgobqxqxnu.supabase.co/functions/v1/maxishop-test-mail-queue';
const MAXI_QUEUE_TEST_RECIPIENT = 'maxishop.re@gmail.com';
const MAXI_QUEUE_PENDING = 'MAXISHOP_TEST_QUEUE_PENDING_V1';

function maxiQueueRequest_(data) {
  const secret = PropertiesService.getScriptProperties().getProperty('MAXISHOP_MAIL_SECRET');
  if (!secret) throw new Error('Clé de la file non configurée.');
  const raw = JSON.stringify(data);
  const ts = String(Math.floor(Date.now()/1000));
  const signature = Utilities.computeHmacSha256Signature('maxishop-mail-queue-v1.'+ts+'.'+raw,secret,Utilities.Charset.UTF_8)
    .map(b => ('0'+(b & 255).toString(16)).slice(-2)).join('');
  const response = UrlFetchApp.fetch(MAXI_QUEUE_URL, {
    method:'post',contentType:'application/json',payload:raw,
    headers:{'x-maxishop-time':ts,'x-maxishop-signature':signature},
    followRedirects:false,muteHttpExceptions:true
  });
  if (response.getResponseCode() !== 200) throw new Error('File indisponible : HTTP '+response.getResponseCode());
  const value = JSON.parse(response.getContentText());
  if (!value || value.ok !== true) throw new Error('Réponse de file invalide.');
  return value;
}

function traiterNotificationsMaxiTest() {
  const lock=LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const props=PropertiesService.getScriptProperties();
    // Une tentative non confirmée n'est jamais réexpédiée automatiquement.
    const pending=props.getProperty(MAXI_QUEUE_PENDING);
    if (pending) {
      const job=JSON.parse(pending);
      maxiQueueRequest_({action:'ack',job:job.id,claim:job.claim,result:job.result==='sent'?'sent':'uncertain'});
      props.deleteProperty(MAXI_QUEUE_PENDING);
      return;
    }
    if (MailApp.getRemainingDailyQuota()<1) return;
    const claim=Utilities.getUuid();
    const job=maxiQueueRequest_({action:'claim',claim}).job;
    if (!job) return;
    const names={confirmation:'Confirmation de commande',expedition:'Expédition',livraison:'Livraison',incident:'Incident de livraison'};
    const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    if (!uuid.test(job.id)||!uuid.test(job.order_id)||job.claim_token!==claim||!Object.prototype.hasOwnProperty.call(names,job.kind)) throw new Error('Tâche invalide.');
    const saved={id:job.id,claim:claim,result:'uncertain'};
    props.setProperty(MAXI_QUEUE_PENDING,JSON.stringify(saved));
    // Aucun destinataire, objet ou contenu libre ne provient du serveur.
    MailApp.sendEmail({to:MAXI_QUEUE_TEST_RECIPIENT,subject:'[TEST MAXI SHOP] '+names[job.kind],
      body:'Notification de démonstration MAXI SHOP 974.\nScénario : '+names[job.kind]+'\nRéférence de test : '+job.order_id+'\nAucune vente, livraison ou transaction réelle.\nNe pas transmettre à un client.',
      name:'MAXI SHOP 974',replyTo:MAXI_QUEUE_TEST_RECIPIENT});
    saved.result='sent';
    props.setProperty(MAXI_QUEUE_PENDING,JSON.stringify(saved));
    maxiQueueRequest_({action:'ack',job:job.id,claim:claim,result:'sent'});
    props.deleteProperty(MAXI_QUEUE_PENDING);
  } finally {lock.releaseLock();}
}

function installerNotificationsMaxiTest() {
  const found=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='traiterNotificationsMaxiTest');
  if (found.length>1) throw new Error('Plusieurs déclencheurs : vérifier manuellement.');
  if (!found.length) ScriptApp.newTrigger('traiterNotificationsMaxiTest').timeBased().everyMinutes(5).create();
}

function arreterNotificationsMaxiTest() {
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='traiterNotificationsMaxiTest').forEach(t=>ScriptApp.deleteTrigger(t));
}
