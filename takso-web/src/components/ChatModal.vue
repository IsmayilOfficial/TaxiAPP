<template>
  <v-dialog v-model="isOpen" max-width="460px" persistent>
    <v-card class="elevation-4 tx-chat-card">
      <div class="tx-chat-head">
        <div class="tx-chat-head-title">
          <i class="material-icons" style="font-size: 19px;">chat</i>
          <span>Trip Chat — {{ peerName || 'Driver / Rider' }}</span>
        </div>
        <button type="button" class="tx-chat-close" aria-label="Close chat" @click="close">
          <i class="material-icons" style="font-size: 18px;">close</i>
        </button>
      </div>

      <div class="tx-chat-body" ref="chatScroll">
        <div v-if="messages.length === 0" class="tx-chat-empty">
          <i class="material-icons" style="font-size: 32px; opacity: 0.55;">forum</i>
          <div style="margin-top: 8px; font-weight: 600;">No messages yet</div>
          <div style="font-size: 12px;">Send a quick note or use quick replies below</div>
        </div>

        <div
          v-for="msg in messages"
          :key="msg.id || msg.createdAt"
          class="tx-chat-row"
          :class="isMyMessage(msg) ? 'is-mine' : 'is-peer'"
        >
          <div class="tx-chat-bubble" :class="isMyMessage(msg) ? 'is-mine' : 'is-peer'">
            <div class="tx-chat-sender">
              {{ isMyMessage(msg) ? 'You' : (msg.senderName || 'Participant') }}
            </div>
            <div style="word-break: break-word; font-size: 13.5px;">{{ msg.message }}</div>
            <div class="tx-chat-time">
              {{ formatTime(msg.createdAt) }}
            </div>
          </div>
        </div>

        <div v-if="typingUser" class="tx-chat-typing">
          {{ typingUser }} is typing...
        </div>
      </div>

      <div class="tx-chat-footer">
        <div class="tx-chat-quick">
          <button
            v-for="(qr, idx) in quickReplies"
            :key="idx"
            type="button"
            class="tx-btn tx-btn-ghost tx-btn-sm"
            style="font-size: 11.5px; padding: 4px 10px;"
            @click="sendQuickReply(qr)"
          >
            {{ qr }}
          </button>
        </div>

        <div class="tx-chat-compose">
          <input
            v-model="newMessage"
            type="text"
            class="tx-input"
            placeholder="Type a message..."
            @keyup.enter="send"
            @input="onTyping"
          />
          <button type="button" class="tx-btn tx-btn-primary tx-btn-sm" @click="send">
            <i class="material-icons" style="font-size: 16px;">send</i>
          </button>
        </div>
      </div>
    </v-card>
  </v-dialog>
</template>

<script>
import { apiRequest } from '../services/api';

export default {
  name: 'ChatModal',
  props: {
    value: { type: Boolean, default: false },
    bookingId: { type: Number, required: true },
    peerName: { type: String, default: '' },
    currentUser: { type: Object, required: true },
  },
  data() {
    return {
      isOpen: this.value,
      messages: [],
      newMessage: '',
      typingUser: '',
      typingTimer: null,
      quickReplies: [
        "I'm arriving in 2 mins",
        "Where are you exactly?",
        "Waiting at the pickup spot",
        "Thanks for the smooth ride!",
        "On my way now",
      ],
    };
  },
  watch: {
    value(val) {
      this.isOpen = val;
      if (val && this.bookingId) {
        this.fetchMessages();
        this.joinSocketRoom();
      }
    },
    isOpen(val) {
      this.$emit('input', val);
    },
  },
  mounted() {
    if (this.isOpen && this.bookingId) {
      this.fetchMessages();
      this.joinSocketRoom();
    }
    this.setupSocketListeners();
  },
  methods: {
    async fetchMessages() {
      if (!this.bookingId) return;
      try {
        const res = await apiRequest(`/bookings/${this.bookingId}/chat`);
        this.messages = res.data || [];
        this.scrollToBottom();
      } catch (err) {
        console.error('Failed to fetch chat messages:', err);
      }
    },
    joinSocketRoom() {
      const socket = window.taxiappSocket;
      if (socket && this.bookingId) {
        socket.emit('booking:join', this.bookingId);
      }
    },
    setupSocketListeners() {
      const socket = window.taxiappSocket;
      if (!socket) return;

      socket.on('chat:message', (msg) => {
        if (msg && msg.bookingId === this.bookingId) {
          if (!this.messages.some((m) => m.id === msg.id)) {
            this.messages.push(msg);
            this.scrollToBottom();
            if (msg.senderId !== this.currentUser.id && !this.isOpen) {
              this.$emit('new-message', msg);
            }
          }
        }
      });

      socket.on('chat:typing', (data) => {
        if (data && data.userId !== this.currentUser.id) {
          this.typingUser = data.isTyping ? data.userName : '';
        }
      });
    },
    async send() {
      const text = this.newMessage.trim();
      if (!text || !this.bookingId) return;

      try {
        const socket = window.taxiappSocket;
        if (socket) {
          socket.emit('chat:send', { bookingId: this.bookingId, message: text });
        } else {
          await apiRequest(`/bookings/${this.bookingId}/chat`, {
            method: 'POST',
            body: { message: text },
          });
        }
        this.newMessage = '';
      } catch (err) {
        console.error('Failed to send message:', err);
      }
    },
    sendQuickReply(text) {
      this.newMessage = text;
      this.send();
    },
    onTyping() {
      const socket = window.taxiappSocket;
      if (socket && this.bookingId) {
        socket.emit('chat:typing', { bookingId: this.bookingId, isTyping: true });
        clearTimeout(this.typingTimer);
        this.typingTimer = setTimeout(() => {
          socket.emit('chat:typing', { bookingId: this.bookingId, isTyping: false });
        }, 2000);
      }
    },
    isMyMessage(msg) {
      return msg.senderId === this.currentUser.id;
    },
    formatTime(dt) {
      if (!dt) return '';
      const d = new Date(dt);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    },
    scrollToBottom() {
      this.$nextTick(() => {
        const container = this.$refs.chatScroll;
        if (container) {
          container.scrollTop = container.scrollHeight;
        }
      });
    },
    close() {
      this.isOpen = false;
    },
  },
};
</script>

<style scoped>
.tx-chat-card {
  background: var(--tx-surface) !important;
  color: var(--tx-text) !important;
  border: 1px solid var(--tx-border-strong);
  border-radius: 16px;
  overflow: hidden;
}
.tx-chat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 16px;
  background: var(--tx-surface-2);
  border-bottom: 1px solid var(--tx-border);
}
.tx-chat-head-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: var(--tx-font-display);
  font-weight: 700;
  font-size: 14.5px;
  color: var(--tx-text);
}
.tx-chat-close {
  background: transparent;
  border: 1px solid var(--tx-border);
  color: var(--tx-muted);
  border-radius: 8px;
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.tx-chat-close:hover {
  color: var(--tx-text);
  background: var(--tx-surface);
}
.tx-chat-body {
  height: 340px;
  overflow-y: auto;
  padding: 16px;
  background: var(--tx-bg);
}
.tx-chat-empty {
  text-align: center;
  color: var(--tx-muted);
  padding: 64px 16px;
  font-size: 13px;
}
.tx-chat-row {
  display: flex;
  margin-bottom: 10px;
}
.tx-chat-row.is-mine {
  justify-content: flex-end;
}
.tx-chat-row.is-peer {
  justify-content: flex-start;
}
.tx-chat-bubble {
  max-width: 78%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--tx-border);
}
.tx-chat-bubble.is-mine {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  border-color: var(--tx-accent);
}
.tx-chat-bubble.is-peer {
  background: var(--tx-surface);
  color: var(--tx-text);
  border-color: var(--tx-border-strong);
}
.tx-chat-sender {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.78;
  margin-bottom: 3px;
}
.tx-chat-time {
  font-size: 10px;
  opacity: 0.68;
  text-align: right;
  margin-top: 4px;
}
.tx-chat-typing {
  font-size: 12px;
  font-style: italic;
  color: var(--tx-muted);
  margin-top: 4px;
}
.tx-chat-footer {
  padding: 12px 14px;
  background: var(--tx-surface);
  border-top: 1px solid var(--tx-border);
}
.tx-chat-quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}
.tx-chat-compose {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>

