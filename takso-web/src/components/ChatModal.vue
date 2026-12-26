<template>
  <v-dialog v-model="isOpen" max-width="460px" persistent>
    <v-card class="elevation-4 rounded-xl overflow-hidden">
      <v-toolbar color="primary" dark dense flat>
        <v-icon left>mdi-chat</v-icon>
        <v-toolbar-title class="subtitle-1 font-weight-bold">
          Trip Chat — {{ peerName || 'Driver / Rider' }}
        </v-toolbar-title>
        <v-spacer></v-spacer>
        <v-btn icon dark @click="close">
          <v-icon>mdi-close</v-icon>
        </v-btn>
      </v-toolbar>

      <v-card-text class="pa-4 grey lighten-4 chat-container" style="height: 360px; overflow-y: auto;" ref="chatScroll">
        <div v-if="messages.length === 0" class="text-center text--secondary py-12">
          <v-icon large color="grey lighten-1">mdi-message-text-outline</v-icon>
          <div class="mt-2 font-weight-medium">No messages yet</div>
          <div class="caption">Send a quick note or use quick replies below</div>
        </div>

        <div
          v-for="msg in messages"
          :key="msg.id || msg.createdAt"
          class="d-flex mb-3"
          :class="isMyMessage(msg) ? 'justify-end' : 'justify-start'"
        >
          <div
            class="pa-3 rounded-lg elevation-1"
            :style="{
              maxWidth: '75%',
              backgroundColor: isMyMessage(msg) ? '#1976D2' : '#FFFFFF',
              color: isMyMessage(msg) ? '#FFFFFF' : '#2C3E50',
            }"
          >
            <div class="caption font-weight-bold mb-1" :style="{ color: isMyMessage(msg) ? '#E3F2FD' : '#757575' }">
              {{ isMyMessage(msg) ? 'You' : (msg.senderName || 'Participant') }}
            </div>
            <div class="body-2" style="word-break: break-word;">{{ msg.message }}</div>
            <div class="text-right caption mt-1" :style="{ color: isMyMessage(msg) ? '#BBDEFB' : '#9E9E9E', fontSize: '10px' }">
              {{ formatTime(msg.createdAt) }}
            </div>
          </div>
        </div>

        <div v-if="typingUser" class="caption font-italic text--secondary mb-2">
          {{ typingUser }} is typing...
        </div>
      </v-card-text>

      <v-card-actions class="px-3 py-2 bg-white flex-column align-stretch">
        <div class="d-flex flex-wrap mb-2" style="gap: 6px;">
          <v-chip
            v-for="(qr, idx) in quickReplies"
            :key="idx"
            x-small
            outlined
            color="primary"
            @click="sendQuickReply(qr)"
          >
            {{ qr }}
          </v-chip>
        </div>

        <v-text-field
          v-model="newMessage"
          label="Type a message..."
          outlined
          dense
          hide-details
          append-icon="mdi-send"
          @click:append="send"
          @keyup.enter="send"
          @input="onTyping"
        ></v-text-field>
      </v-card-actions>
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
