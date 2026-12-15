<style scoped lang="scss">
  table {
    max-width: 500px;
    margin-bottom: 1rem
  }

</style>

<template>
  <main>
    <h1>Products</h1>
    <table>
      <thead>
        <tr>
          <th @click="toggle('name')">
            Name
          </th>
          <th @click="toggle('type')">
            Type
          </th>
          <th @click="toggle('price')">
            Price
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="product in sorted" :key="product.id">
          <td v-text="product.name" />
          <td v-text="product.type" />
          <td v-text="`£${product.price}`" />
          <td>
            <a href="javascript:void(0)" @click="forms.editProduct(product)">
              <font-awesome-icon :icon="['fas', 'pen-to-square']" />
            </a>
          </td>
        </tr>
      </tbody>
    </table>
    <div>
      <button type="button" class="button primary" @click="forms.newProduct()">
        New Product
      </button>
    </div>
  </main>
</template>

<script setup lang="ts">
import { num } from '~/utils/format'

useHead({ title: 'Products' })
const data = useDataStore()
const forms = useForms()
const { sorted, toggle } = useSortable(() => data.products, {
  name: { value: product => product.name, text: true },
  type: { value: product => product.type, text: true },
  price: { value: product => num(product.price) }
})
</script>
