import { joinRoom } from 'https://esm.run/trystero';

let room = null, action = null, peerUserId = null;

window.Net = {
  open(code) {
    if (room) room.leave();
    peerUserId = null;
    room = joinRoom({ appId: 'battle-halma-checkers' }, code);
    action = room.makeAction('g');

    room.onUserJoin(({ userId }) => {
      if (peerUserId) return;
      peerUserId = userId;
      window.onNetJoin();
    });

    room.onUserLeave(({ userId }) => {
      if (userId !== peerUserId) return;
      peerUserId = null;
      window.onNetLeave();
    });

    action.onMessage((data, { userId }) => {
      if (!peerUserId) {
        peerUserId = userId;
        window.onNetJoin();
      }
      if (userId === peerUserId) window.onNetMsg(data);
    });
  },

  close() {
    if (room) room.leave();
    room = action = null;
    peerUserId = null;
  },

  send(d) {
    if (action && peerUserId) {
      action.send(d, { target: peerUserId });
    }
  }
};

const h = location.hash.slice(1);
if (h) gameReady.then(() => window.netOpen(h, false));
