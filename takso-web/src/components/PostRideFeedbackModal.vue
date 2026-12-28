<template>
  <div v-if="visible && booking" class="tx-modal-backdrop" @click.self="onCancel">
    <div class="tx-modal tx-feedback-modal" role="dialog" aria-modal="true" aria-labelledby="feedback-modal-title">
      <!-- Header -->
      <div class="tx-fb-header">
        <div>
          <div class="tx-fb-eyebrow">
            {{ isDriverRole ? 'Driver Feedback · Post-Ride Review' : 'Trip Completed · Rate Your Ride' }}
          </div>
          <h2 id="feedback-modal-title" class="tx-fb-title">
            {{ isDriverRole ? 'Rate Your Passenger' : 'How Was Your Chauffeur?' }}
          </h2>
        </div>
        <button
          type="button"
          class="tx-btn tx-btn-ghost tx-btn-sm"
          :disabled="submitting"
          aria-label="Close feedback modal"
          @click="onCancel"
        >
          <i class="material-icons" style="font-size: 18px;">close</i>
        </button>
      </div>

      <!-- Counterpart & Trip Context -->
      <div class="tx-surface-sub tx-fb-context">
        <div class="tx-fb-person-row">
          <div class="tx-fb-avatar-wrap">
            <img
              v-if="!isDriverRole && driverAvatar && !avatarBroken"
              :src="driverAvatar"
              :alt="counterpartName"
              referrerPolicy="no-referrer"
              class="tx-fb-avatar"
              @error="avatarBroken = true"
            />
            <div v-else class="tx-fb-avatar-fallback" aria-hidden="true">
              {{ counterpartInitials }}
            </div>
          </div>

          <div style="flex: 1; min-width: 0;">
            <div class="tx-fb-person-name">{{ counterpartName }}</div>
            <div class="tx-muted tx-fb-meta">
              <span class="tx-num">★ {{ Number(counterpartRating).toFixed(2) }}</span>
              <span aria-hidden="true">·</span>
              <template v-if="!isDriverRole && booking.vehicle">
                <span>{{ booking.vehicle.make }} {{ booking.vehicle.model }}</span>
                <span aria-hidden="true">·</span>
                <span class="tx-mono">{{ booking.vehicle.plateNumber }}</span>
              </template>
              <template v-else-if="isDriverRole">
                <span>Passenger</span>
                <span aria-hidden="true">·</span>
                <span class="tx-mono">{{ booking.bookingCode }}</span>
              </template>
              <template v-else>
                <span class="tx-mono">{{ booking.bookingCode }}</span>
              </template>
            </div>
          </div>

          <div style="text-align: right; flex-shrink: 0;">
            <div class="tx-num" style="font-weight: 700; font-size: 16px; color: var(--tx-accent-text);">
              €{{ Number(booking.finalFare || booking.estimatedFare || 0).toFixed(2) }}
            </div>
            <div class="tx-mono tx-muted" style="font-size: 11px;">
              {{ (booking.paymentMethod || 'wallet').toUpperCase() }}
            </div>
          </div>
        </div>

        <div class="tx-fb-route">
          <span class="tx-mono" style="font-size: 11.5px; color: var(--tx-accent-text);">{{ booking.bookingCode }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ booking.pickupAddress }} → {{ booking.destinationAddress }}</span>
        </div>
      </div>

      <!-- Star Rating Selector -->
      <div style="margin-top: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 10px;">
          <label class="tx-label" style="margin-bottom: 0;">Overall Rating</label>
          <span class="tx-fb-score-label" :class="score <= 2 ? 'is-low' : score >= 4 ? 'is-high' : ''">
            {{ activeScoreLabel }}
          </span>
        </div>

        <div class="tx-star-row" role="radiogroup" aria-label="Star rating">
          <button
            v-for="s in [1, 2, 3, 4, 5]"
            :key="s"
            type="button"
            class="tx-star-btn"
            :class="{ 'is-filled': (hoverScore || score) >= s, 'is-active': score === s }"
            :aria-label="`${s} out of 5 stars`"
            :aria-checked="score === s"
            role="radio"
            @mouseenter="hoverScore = s"
            @mouseleave="hoverScore = 0"
            @click="selectScore(s)"
          >
            <i class="material-icons" style="font-size: 28px;">
              {{ (hoverScore || score) >= s ? 'star' : 'star_border' }}
            </i>
            <span class="tx-num" style="font-size: 11px; font-weight: 700;">{{ s }}</span>
          </button>
        </div>
      </div>

      <!-- Contextual Quick-Feedback Tags -->
      <div style="margin-top: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline;">
          <label class="tx-label" style="margin-bottom: 0;">
            {{ tagsPromptLabel }}
          </label>
          <span class="tx-mono tx-muted" style="font-size: 11px;">{{ selectedTags.length }}/6</span>
        </div>

        <div class="tx-tag-grid">
          <button
            v-for="tag in availableTags"
            :key="tag"
            type="button"
            class="tx-tag-btn"
            :class="{ 'is-selected': selectedTags.includes(tag) }"
            :aria-pressed="selectedTags.includes(tag)"
            @click="toggleTag(tag)"
          >
            <i class="material-icons" style="font-size: 15px;">
              {{ selectedTags.includes(tag) ? 'check' : 'add' }}
            </i>
            <span>{{ tag }}</span>
          </button>
        </div>
      </div>

      <!-- Written Feedback -->
      <div style="margin-top: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline;">
          <label for="post-ride-comment" class="tx-label" style="margin-bottom: 0;">Additional Feedback</label>
          <span class="tx-mono tx-muted" style="font-size: 11px;">{{ comment.length }}/500</span>
        </div>
        <textarea
          id="post-ride-comment"
          v-model="comment"
          rows="3"
          maxlength="500"
          class="tx-textarea"
          style="margin-top: 6px;"
          :placeholder="commentPlaceholder"
        />
      </div>

      <!-- Inline Error -->
      <div v-if="errorMsg" class="tx-fb-error" role="alert">
        <i class="material-icons" style="font-size: 18px;">error_outline</i>
        <span>{{ errorMsg }}</span>
      </div>

      <!-- Actions -->
      <div class="tx-fb-actions">
        <button
          type="button"
          class="tx-btn tx-btn-ghost"
          :disabled="submitting"
          @click="onCancel"
        >
          Maybe Later
        </button>
        <button
          type="button"
          class="tx-btn tx-btn-primary"
          :disabled="submitting || score < 1 || score > 5"
          @click="submitFeedback"
        >
          <i class="material-icons" style="font-size: 17px;">send</i>
          {{ submitting ? 'Submitting...' : 'Submit Feedback' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script>
const PASSENGER_POSITIVE_TAGS = [
  'Smooth driving',
  'Clean cabin',
  'Punctual arrival',
  'Polite & helpful',
  'Optimal route',
  'Safe speed',
];

const PASSENGER_CONSTRUCTIVE_TAGS = [
  'Late arrival',
  'Rough braking',
  'Route detour',
  'Cabin cleanliness',
  'Communication',
];

const DRIVER_POSITIVE_TAGS = [
  'Ready on time',
  'Polite & respectful',
  'Accurate pickup pin',
  'Clean & careful',
  'Pleasant trip',
];

const DRIVER_CONSTRUCTIVE_TAGS = [
  'Delayed pickup',
  'Wrong pickup pin',
  'Left belongings or mess',
  'Destination change',
  'Communication',
];

const SCORE_LABELS = {
  1: 'Needs attention',
  2: 'Below expectations',
  3: 'Satisfactory',
  4: 'Great ride',
  5: 'Exceptional',
};

export default {
  name: 'PostRideFeedbackModal',
  props: {
    visible: {
      type: Boolean,
      default: false,
    },
    booking: {
      type: Object,
      default: null,
    },
    role: {
      type: String,
      default: 'customer', // 'customer' | 'driver'
    },
  },
  data() {
    return {
      score: 5,
      hoverScore: 0,
      selectedTags: [],
      comment: '',
      submitting: false,
      errorMsg: '',
      avatarBroken: false,
    };
  },
  computed: {
    isDriverRole() {
      return this.role === 'driver';
    },
    counterpartName() {
      if (!this.booking) return 'User';
      if (this.isDriverRole) {
        return this.booking.customerName || 'Passenger';
      }
      return (this.booking.driver && this.booking.driver.fullName) || 'Your Chauffeur';
    },
    counterpartInitials() {
      const parts = String(this.counterpartName || 'U').trim().split(/\s+/);
      return parts
        .slice(0, 2)
        .map((p) => p.charAt(0).toUpperCase())
        .join('');
    },
    driverAvatar() {
      return this.booking && this.booking.driver ? this.booking.driver.avatarUrl : '';
    },
    counterpartRating() {
      if (!this.booking) return 5.0;
      if (this.isDriverRole) {
        return this.booking.customerAverageRating || 5.0;
      }
      return (this.booking.driver && this.booking.driver.averageRating) || 4.8;
    },
    activeScoreLabel() {
      const effective = this.hoverScore || this.score;
      return SCORE_LABELS[effective] || 'Select rating';
    },
    availableTags() {
      if (this.isDriverRole) {
        return this.score <= 3 ? DRIVER_CONSTRUCTIVE_TAGS : DRIVER_POSITIVE_TAGS;
      }
      return this.score <= 3 ? PASSENGER_CONSTRUCTIVE_TAGS : PASSENGER_POSITIVE_TAGS;
    },
    tagsPromptLabel() {
      return this.score <= 3
        ? 'What Could Be Improved? (Optional)'
        : 'Highlights From This Trip (Optional)';
    },
    commentPlaceholder() {
      if (this.isDriverRole) {
        return 'Share notes on pickup accuracy, passenger courtesy, or trip handoff...';
      }
      return 'Share highlights about vehicle comfort, driving style, or route timing...';
    },
  },
  watch: {
    visible(val) {
      if (val) {
        this.resetForm();
      }
    },
    booking(newVal, oldVal) {
      if (newVal && (!oldVal || newVal.id !== oldVal.id)) {
        this.resetForm();
      }
    },
  },
  methods: {
    resetForm() {
      this.score = 5;
      this.hoverScore = 0;
      this.selectedTags = [];
      this.comment = '';
      this.errorMsg = '';
      this.avatarBroken = false;
    },
    selectScore(val) {
      this.score = val;
      const allowed = new Set(this.availableTags);
      this.selectedTags = this.selectedTags.filter((t) => allowed.has(t));
    },
    toggleTag(tag) {
      const idx = this.selectedTags.indexOf(tag);
      if (idx >= 0) {
        this.selectedTags.splice(idx, 1);
      } else if (this.selectedTags.length < 6) {
        this.selectedTags.push(tag);
      }
    },
    onCancel() {
      if (this.submitting) return;
      this.$emit('close');
    },
    async submitFeedback() {
      if (!this.booking || this.submitting) return;
      if (this.score < 1 || this.score > 5) {
        this.errorMsg = 'Please choose a star rating from 1 to 5.';
        return;
      }
      this.submitting = true;
      this.errorMsg = '';
      try {
        const res = await this.$store.dispatch('booking/submitRideFeedback', {
          bookingId: this.booking.id,
          score: this.score,
          tags: this.selectedTags.slice(),
          comment: this.comment.trim(),
        });
        this.$store.dispatch('notification/pushToast', {
          title: 'Feedback Recorded',
          message: this.isDriverRole
            ? `Thank you for rating ${this.counterpartName} (${this.score}/5).`
            : `Thank you for rating your ride (${this.score}/5).`,
          variant: 'success',
        });
        this.$emit('submitted', res);
      } catch (err) {
        this.errorMsg = (err && err.message) || 'Unable to submit feedback right now.';
      } finally {
        this.submitting = false;
      }
    },
  },
};
</script>

<style scoped>
.tx-feedback-modal {
  max-width: 560px;
}
.tx-fb-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}
.tx-fb-eyebrow {
  font-size: 12px;
  font-weight: 600;
  color: var(--tx-accent-text);
  letter-spacing: 0.02em;
}
.tx-fb-title {
  margin: 4px 0 0;
  font-size: 22px;
  line-height: 1.25;
}
.tx-fb-context {
  padding: 14px;
  margin-top: 16px;
}
.tx-fb-person-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.tx-fb-avatar-wrap {
  width: 46px;
  height: 46px;
  flex-shrink: 0;
}
.tx-fb-avatar {
  width: 46px;
  height: 46px;
  border-radius: 12px;
  object-fit: cover;
  border: 1px solid var(--tx-border-strong);
}
.tx-fb-avatar-fallback {
  width: 46px;
  height: 46px;
  border-radius: 12px;
  background: var(--tx-surface);
  border: 1px solid var(--tx-border-strong);
  color: var(--tx-accent-text);
  font-family: var(--tx-font-display);
  font-weight: 700;
  font-size: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.tx-fb-person-name {
  font-weight: 700;
  font-size: 15.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tx-fb-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
  margin-top: 2px;
}
.tx-fb-route {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--tx-border);
  font-size: 12.5px;
  color: var(--tx-muted);
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
}
.tx-fb-score-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--tx-muted);
}
.tx-fb-score-label.is-high {
  color: var(--tx-success);
}
.tx-fb-score-label.is-low {
  color: var(--tx-warning);
}
.tx-star-row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.tx-star-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 58px;
  border-radius: 12px;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface-2);
  color: var(--tx-muted);
  cursor: pointer;
  transition: transform 150ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}
.tx-star-btn:hover {
  transform: translateY(-1px);
  border-color: var(--tx-accent);
}
.tx-star-btn:focus-visible {
  outline: 2px solid var(--tx-accent);
  outline-offset: 2px;
}
.tx-star-btn.is-filled {
  color: var(--tx-accent-text);
  border-color: rgba(198, 255, 0, 0.45);
  background: rgba(198, 255, 0, 0.08);
}
.tx-star-btn.is-active {
  border-color: var(--tx-accent);
  background: rgba(198, 255, 0, 0.14);
}
.tx-tag-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.tx-tag-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface-2);
  color: var(--tx-text);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}
.tx-tag-btn:hover {
  border-color: var(--tx-text);
}
.tx-tag-btn:focus-visible {
  outline: 2px solid var(--tx-accent);
  outline-offset: 2px;
}
.tx-tag-btn.is-selected {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  border-color: var(--tx-accent);
  font-weight: 700;
}
.tx-fb-error {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255, 92, 104, 0.14);
  border: 1px solid rgba(255, 92, 104, 0.4);
  color: var(--tx-error);
  font-size: 13px;
}
.tx-fb-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 18px;
}
</style>
