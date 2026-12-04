import { WebSocket, WebSocketServer } from 'ws';
import { once } from 'node:events';

export async function watchStudents(collection, db, wsPort, onChange) {
  const ws = new WebSocketServer({ host: '127.0.0.1', port: wsPort });
  try { await once(ws, 'listening'); }
  catch (error) { ws.close(); throw error; }
  const { operationTime } = await db.command({ ping: 1 }).catch(error => { ws.close(); throw error; });
  const stream = collection.watch([{ $match: { operationType: { $in: ['insert', 'update', 'delete', 'replace'] } } }], {
    fullDocument: 'updateLookup', startAtOperationTime: operationTime,
  });
  let closing = false;
  const run = (async () => {
    for await (const change of stream) {
      onChange();
      const message = {
        operation: change.operationType,
        id: change.documentKey._id.toHexString(),
        data: change.fullDocument ? { name: change.fullDocument.name, grade: change.fullDocument.grade } : undefined,
        fields: change.updateDescription?.updatedFields,
      };
      console.log('[CHANGE]', message.operation, message.id);
      for (const client of ws.clients) if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(message));
    }
  })().catch(error => { if (!closing) console.error('Change Stream:', error.codeName || error.name); });

  return {
    port: ws.address().port,
    stop: async () => {
      closing = true;
      const closeWs = new Promise(resolve => ws.close(resolve));
      for (const client of ws.clients) client.terminate();
      await Promise.all([stream.close(), run, closeWs]);
    },
  };
}
