<style scoped lang="scss">
.hamburger {
  position: fixed;
  top: 1rem;
  left: 1rem;
  z-index: 40;
  width: 2.5rem;
  height: 2.5rem;
  padding: .5rem;
  background: transparent;
  border: none;
  cursor: pointer;

  .bar {
    display: block;
    width: 100%;
    height: 2px;
    margin: 5px 0;
    background: var(--primaryColor);
    transition: transform .2s ease, opacity .2s ease;
  }

  &.is-active {
    .bar:nth-child(1) {
      transform: translateY(7px) rotate(45deg);
    }

    .bar:nth-child(2) {
      opacity: 0;
    }

    .bar:nth-child(3) {
      transform: translateY(-7px) rotate(-45deg);
    }
  }
}
</style>

<template>
  <button type="button" class="hamburger" :class="{ 'is-active': open }" :aria-expanded="open" aria-label="Menu" @click="toggle">
    <span class="bar" />
    <span class="bar" />
    <span class="bar" />
  </button>
</template>

<script setup lang="ts">
// The menu button on small screens. The layout's CSS shows and hides the nav from the class on <html>.
const open = ref(false)
const route = useRoute()

function set(value: boolean) {
  open.value = value
  document.documentElement.classList.toggle('nav_open', value)
  document.documentElement.classList.toggle('nav_close', !value)
}

const toggle = () => set(!open.value)
watch(() => route.fullPath, () => set(false))
onBeforeUnmount(() => set(false))
</script>
