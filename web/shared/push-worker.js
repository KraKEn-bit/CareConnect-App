self.addEventListener('push',event=>{
  const {id,kind}=event.data?.json()||{};
  event.waitUntil(self.registration.showNotification('CareConnect alert',{
    body:kind==='message'?'New emergency room message.':kind==='overdue'?'Hospital update overdue. Review the incident.':'Open your dashboard to review the latest alert.',
    tag:self.registration.scope+id
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const scope=self.registration.scope;
  const url=scope.endsWith('/patient/')?scope+'home.html':scope;
  event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    const tab=list.find(c=>c.url.startsWith(url));
    if(tab){tab.postMessage('refresh-alerts');return tab.focus();}
    return clients.openWindow(url);
  }));
});
