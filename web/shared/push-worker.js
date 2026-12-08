self.addEventListener('push',event=>{
  const id=event.data?.json()?.id;
  event.waitUntil(self.registration.showNotification('CareConnect alert',{
    body:'Open your dashboard to review the latest alert.',
    tag:self.registration.scope+id
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=self.registration.scope;
  event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    const tab=list.find(c=>c.url.startsWith(url));
    if(tab){tab.postMessage('refresh-alerts');return tab.focus();}
    return clients.openWindow(url);
  }));
});
