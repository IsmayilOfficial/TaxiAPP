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
              €{{ tripFare.toFixed(2) }}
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
            <i class="material-icons" style="font-size: 26px;">
              {{ (hoverScore || score) >= s ? 'star' : 'star_border' }}
            </i>
            <span class="tx-num" style="font-size: 11px; font-weight: 700;">{{ s }}</span>
          </button>
        </div>
      </div>

      <!-- Driver Compliment Badges (Passenger Rating Only) -->
      <div v-if="!isDriverRole" style="margin-top: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 10px;">
          <label class="tx-label" style="margin-bottom: 0;">Driver Compliment Badges</label>
          <span class="tx-mono tx-muted" style="font-size: 11px;">{{ selectedCompliments.length }}/6</span>
        </div>
        <div class="tx-badge-grid">
          <button
            v-for="badge in complimentBadges"
            :key="badge.id"
            type="button"
            class="tx-compliment-card"
            :class="{ 'is-selected': selectedCompliments.includes(badge.id) }"
            :aria-pressed="selectedCompliments.includes(badge.id)"
            @click="toggleCompliment(badge.id)"
          >
            <span class="tx-compliment-icon">
              <i class="material-icons" style="font-size: 18px;">{{ badge.icon }}</i>
            </span>
            <span class="tx-compliment-text">
              <span class="tx-compliment-label">{{ badge.label }}</span>
              <span class="tx-compliment-hint">{{ badge.hint }}</span>
            </span>
          </button>
        </div>
      </div>

      <!-- Driver Tip Selector (Passenger Rating Only) -->
      <div v-if="!isDriverRole" class="tx-tip-box">
        <div class="tx-tip-head">
          <div>
            <label class="tx-label" style="margin-bottom: 2px;">Add a Tip for {{ counterpartFirstName }}</label>
            <div class="tx-muted" style="font-size: 12px;">100% goes straight to your driver’s wallet</div>
          </div>
          <span class="tx-mono tx-muted" style="font-size: 11.5px;">
            Wallet €{{ walletBalance.toFixed(2) }}
          </span>
        </div>

        <div class="tx-tip-presets" role="radiogroup" aria-label="Tip amount">
          <button
            v-for="preset in tipPresets"
            :key="preset"
            type="button"
            class="tx-tip-btn tx-num"
            :class="{ 'is-active': !customTipMode && tipAmount === preset }"
            @click="selectPresetTip(preset)"
          >
            {{ preset === 0 ? 'No tip' : `€${preset}` }}
          </button>
          <button
            type="button"
            class="tx-tip-btn"
            :class="{ 'is-active': customTipMode }"
            @click="enableCustomTip"
          >
            Custom
          </button>
        </div>

        <div v-if="customTipMode" style="margin-top: 10px; display: flex; align-items: center; gap: 10px;">
          <div style="position: relative; flex: 1;">
            <span class="tx-tip-currency tx-mono">€</span>
            <input
              ref="customTipInput"
              v-model="customTipInput"
              type="number"
              min="0"
              max="100"
              step="0.50"
              class="tx-input tx-num"
              style="padding-left: 28px;"
              placeholder="3.50"
            />
          </div>
          <span class="tx-muted" style="font-size: 12px; white-space: nowrap;">Max €100.00</span>
        </div>

        <div v-if="effectiveTip > 0" class="tx-tip-summary">
          <span>Fare €{{ tripFare.toFixed(2) }} + Tip €{{ effectiveTip.toFixed(2) }}</span>
          <strong class="tx-num" style="color: var(--tx-accent-text);">Total €{{ (tripFare + effectiveTip).toFixed(2) }}</strong>
        </div>

        <div v-if="tipExceedsWallet" class="tx-tip-warn">
          <i class="material-icons" style="font-size: 15px;">account_balance_wallet</i>
          <span>Tip (€{{ effectiveTip.toFixed(2) }}) exceeds wallet balance (€{{ walletBalance.toFixed(2) }}).</span>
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
          :disabled="submitting || score < 1 || score > 5 || tipExceedsWallet"
          @click="submitFeedback"
        >
          <i class="material-icons" style="font-size: 17px;">send</i>
          {{ submitButtonLabel }}
        </button>
      </div>
    </div>
  </div>
</template>

<script>
import { DRIVER_COMPLIMENT_BADGES } from '../constants/compliments';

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
      selectedCompliments: [],
      tipPresets: [0, 1, 2, 5],
      tipAmount: 0,
      customTipMode: false,
      customTipInput: '',
      comment: '',
      submitting: false,
      errorMsg: '',
      avatarBroken: false,
      complimentBadges: DRIVER_COMPLIMENT_BADGES,
    };
  },
  computed: {
    isDriverRole() {
      return this.role === 'driver';
    },
    tripFare() {
      if (!this.booking) return 0;
      return Number(this.booking.finalFare || this.booking.estimatedFare || 0);
    },
    walletBalance() {
      return Number(this.$store.getters.wallet || 0);
    },
    effectiveTip() {
      if (this.isDriverRole) return 0;
      if (!this.customTipMode) {
        return Number(Number(this.tipAmount || 0).toFixed(2));
      }
      const parsed = Number(this.customTipInput);
      if (!Number.isFinite(parsed) || parsed <= 0) return 0;
      return Number(Math.min(100, parsed).toFixed(2));
    },
    tipExceedsWallet() {
      return !this.isDriverRole && this.effectiveTip > this.walletBalance;
    },
    counterpartName() {
      if (!this.booking) return 'User';
      if (this.isDriverRole) {
        return this.booking.customerName || 'Passenger';
      }
      return (this.booking.driver && this.booking.driver.fullName) || 'Your Chauffeur';
    },
    counterpartFirstName() {
      return String(this.counterpartName || 'Driver').trim().split(/\s+/)[0];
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
        : 'Quick Highlights (Optional)';
    },
    commentPlaceholder() {
      if (this.isDriverRole) {
        return 'Share notes on pickup accuracy, passenger courtesy, or trip handoff...';
      }
      return 'Share highlights about vehicle comfort, driving style, or route timing...';
    },
    submitButtonLabel() {
      if (this.submitting) return 'Submitting...';
      if (!this.isDriverRole && this.effectiveTip > 0) {
        return `Submit & Tip €${this.effectiveTip.toFixed(2)}`;
      }
      return 'Submit Feedback';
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
      this.selectedCompliments = [];
      this.tipAmount = 0;
      this.customTipMode = false;
      this.customTipInput = '';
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
    toggleCompliment(id) {
      const idx = this.selectedCompliments.indexOf(id);
      if (idx >= 0) {
        this.selectedCompliments.splice(idx, 1);
      } else if (this.selectedCompliments.length < 6) {
        this.selectedCompliments.push(id);
      }
    },
    selectPresetTip(amount) {
      this.customTipMode = false;
      this.customTipInput = '';
      this.tipAmount = amount;
      this.errorMsg = '';
    },
    enableCustomTip() {
      this.customTipMode = true;
      if (!this.customTipInput && this.tipAmount > 0) {
        this.customTipInput = String(this.tipAmount);
      }
      this.$nextTick(() => {
        if (this.$refs.customTipInput) {
          this.$refs.customTipInput.focus();
        }
      });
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
      if (this.customTipMode && this.customTipInput !== '') {
        const raw = Number(this.customTipInput);
        if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
          this.errorMsg = 'Custom tip must be between €0.00 and €100.00.';
          return;
        }
      }
      if (this.tipExceedsWallet) {
        this.errorMsg = `Insufficient wallet balance (€${this.walletBalance.toFixed(2)}) for a €${this.effectiveTip.toFixed(2)} tip.`;
        return;
      }

      this.submitting = true;
      this.errorMsg = '';
      try {
        const res = await this.$store.dispatch('booking/submitRideFeedback', {
          bookingId: this.booking.id,
          score: this.score,
          tags: this.selectedTags.slice(),
          compliments: this.isDriverRole ? [] : this.selectedCompliments.slice(),
          tipAmount: this.isDriverRole ? 0 : this.effectiveTip,
          comment: this.comment.trim(),
        });
        const tipPart = !this.isDriverRole && this.effectiveTip > 0 ? ` + €${this.effectiveTip.toFixed(2)} tip sent` : '';
        this.$store.dispatch('notification/pushToast', {
          title: 'Feedback Recorded',
          message: this.isDriverRole
            ? `Thank you for rating ${this.counterpartName} (${this.score}/5).`
            : `Thank you for rating your ride (${this.score}/5${tipPart}).`,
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
  max-width: 580px;
  max-height: 92vh;
  overflow-y: auto;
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
  margin-top: 14px;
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
  min-height: 56px;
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
  border-color: var(--tx-accent-border);
  background: var(--tx-accent-soft);
}
.tx-star-btn.is-active {
  border-color: var(--tx-accent);
  background: var(--tx-accent-soft);
}
.tx-badge-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.tx-compliment-card {
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  padding: 9px 11px;
  border-radius: 12px;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface-2);
  color: var(--tx-text);
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, transform 150ms ease;
}
.tx-compliment-card:hover {
  border-color: var(--tx-accent);
  transform: translateY(-1px);
}
.tx-compliment-card.is-selected {
  border-color: var(--tx-accent);
  background: var(--tx-accent-soft);
}
.tx-compliment-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--tx-surface);
  border: 1px solid var(--tx-border);
  color: var(--tx-accent-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.tx-compliment-card.is-selected .tx-compliment-icon {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  border-color: var(--tx-accent);
}
.tx-compliment-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tx-compliment-label {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
}
.tx-compliment-hint {
  font-size: 11px;
  color: var(--tx-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 2px;
}
.tx-tip-box {
  margin-top: 16px;
  padding: 13px 14px;
  border-radius: 12px;
  background: var(--tx-surface-2);
  border: 1px solid var(--tx-border-strong);
}
.tx-tip-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 10px;
}
.tx-tip-presets {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.tx-tip-btn {
  min-height: 38px;
  padding: 6px 8px;
  border-radius: 10px;
  border: 1px solid var(--tx-border-strong);
  background: var(--tx-surface);
  color: var(--tx-text);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}
.tx-tip-btn:hover {
  border-color: var(--tx-accent);
}
.tx-tip-btn.is-active {
  background: var(--tx-accent);
  color: var(--tx-accent-ink);
  border-color: var(--tx-accent);
  font-weight: 700;
}
.tx-tip-currency {
  position: absolute;
  left: 11px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--tx-muted);
  font-size: 14px;
  font-weight: 700;
  pointer-events: none;
}
.tx-tip-summary {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--tx-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12.5px;
  color: var(--tx-muted);
}
.tx-tip-warn {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--tx-error);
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
  background: var(--tx-error-soft);
  border: 1px solid var(--tx-error-border);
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
@media (max-width: 520px) {
  .tx-badge-grid {
    grid-template-columns: 1fr;
  }
  .tx-tip-presets {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
