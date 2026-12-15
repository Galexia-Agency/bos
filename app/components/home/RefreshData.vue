<template>
  <main>
    <section class="span-3">
      <h2>Refresh Data</h2>
      <p style="margin-bottom: 1rem">
        This will take a while
      </p>
      <p v-if="loading" style="margin-bottom: 1rem" v-text="`Loading${'.'.repeat(dots)}`" />
      <p v-else-if="lastSync" style="margin-bottom: 1rem">
        Pandle was last refreshed {{ lastSync }}
      </p>
      <div class="field is-grouped" style="flex-direction: row">
        <button class="button" :disabled="loading" @click="run(() => data.refreshMonthly(false))">
          Refresh Monthly Charts (last 4 months)
        </button>
        <button class="button" :disabled="loading" @click="run(() => data.refreshMonthly(true))">
          Refresh Monthly Charts (all time)
        </button>
        <button class="button" :disabled="loading" @click="run(() => data.refreshLedgers())">
          Refresh Client Profit/Loss accounts
        </button>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
const data = useDataStore()
const loading = ref(false)
const dots = ref(0)
let timer: ReturnType<typeof setInterval> | undefined

const lastSync = computed(() => {
  const latest = Math.max(0, ...Object.values(data.syncs))

  return latest ? new Date(latest).toLocaleString('en-GB') : ''
})

async function run(job: () => Promise<unknown>) {
  loading.value = true
  dots.value = 0
  timer = setInterval(() => { dots.value = (dots.value + 1) % 12 }, 1000)
  try {
    await job()
  } finally {
    clearInterval(timer)
    loading.value = false
  }
}

onBeforeUnmount(() => clearInterval(timer))
</script>
