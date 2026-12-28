<template>
  <svg width="56" height="28" viewBox="0 0 64 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      v-if="category === 'XL'"
      d="M6 21H58V14L52 9H16L8 14L6 21Z"
      :fill="active ? 'var(--tx-accent-soft)' : 'var(--tx-vehicle-fill)'"
      :stroke="active ? 'var(--tx-accent-text)' : 'currentColor'"
      stroke-width="2"
      stroke-linejoin="round"
    />
    <path
      v-else-if="category === 'Premium' || category === 'Business'"
      d="M5 21H59L55 15L42 10H20L11 15L5 21Z"
      :fill="active ? 'var(--tx-accent-soft)' : 'var(--tx-vehicle-fill)'"
      :stroke="active ? 'var(--tx-accent-text)' : 'currentColor'"
      stroke-width="2"
      stroke-linejoin="round"
    />
    <path
      v-else
      d="M7 21H57L53 15L40 11H21L13 15L7 21Z"
      :fill="active ? 'var(--tx-accent-soft)' : 'var(--tx-vehicle-fill)'"
      :stroke="active ? 'var(--tx-accent-text)' : 'currentColor'"
      stroke-width="2"
      stroke-linejoin="round"
    />
    <circle cx="17" cy="22" r="4" fill="var(--tx-vehicle-wheel)" :stroke="active ? 'var(--tx-accent-text)' : 'currentColor'" stroke-width="2" />
    <circle cx="47" cy="22" r="4" fill="var(--tx-vehicle-wheel)" :stroke="active ? 'var(--tx-accent-text)' : 'currentColor'" stroke-width="2" />
  </svg>
</template>

<script>
export default {
  name: 'VehicleIcon',
  props: {
    category: { type: String, default: 'Economy' },
    active: { type: Boolean, default: false },
  },
};
</script>
