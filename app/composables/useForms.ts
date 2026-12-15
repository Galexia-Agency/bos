import { clientFields, contactFields, productFields, projectFields, type Field } from '~~/shared/models/fields'
import { safeURL } from '~~/shared/slug'
import type { Client, Contact, Product, Project } from '~~/shared/types'

/** Turns what a form holds into what the API takes: money to two decimals, blanks to null, flags to booleans. */
export function prepare(values: Record<string, unknown>, fields: Record<string, Field>) {
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(fields)) {
    if (field.hidden || !(key in values)) continue
    let value = values[key]
    if (field.input === 'currency') value = value === '' || value === null || value === undefined ? null : Number(value).toFixed(2)
    else if (field.input === 'checkbox') value = Boolean(value)
    else if (typeof value === 'string') {
      value = value.trim()
      if (value === '' && !field.required) value = null
    }
    out[key] = value
  }

  return out
}

/** Keep the shortname in step with the business name while it still looks like it was made from it. */
export function followName(values: Record<string, unknown>, key: string) {
  if (key !== 'business_name') return
  const current = values.business_shortname ? safeURL(String(values.business_shortname)) : ''
  const next = values.business_name ? safeURL(String(values.business_name)) : ''
  if (current.slice(0, -1) === next || current === next.slice(0, -1) || current.slice(0, -2) === next || current === next.slice(0, -2)) values.business_shortname = next
}

const addressKeys = Object.keys(clientFields).filter(key => key.startsWith('address_') && key !== 'address')

/** Every "add" and "edit" form in the app: open the form, send what came back. */
export function useForms() {
  const data = useDataStore()
  const ui = useUiStore()
  const router = useRouter()

  async function newClient() {
    const values = await ui.openForm({ title: 'New client', fields: clientFields, values: { address_country: 'United Kingdom' }, onChange: followName })
    if (!values) return
    const client = await data.guard(() => data.create('client', prepare(values, clientFields)))
    if (client) await router.push(`/client/${client.business_shortname}`)
  }

  async function editClient(client: Client) {
    const values = await ui.openForm({ title: 'Edit client', fields: clientFields, values: { ...client }, onChange: followName })
    if (!values) return
    const saved = await data.guard(() => data.save('client', client, prepare(values, clientFields) as Partial<Client>))
    if (saved && saved.business_shortname.toLowerCase() !== router.currentRoute.value.params.client) await router.push(`/client/${saved.business_shortname.toLowerCase()}`)
  }

  async function newContact(clientId: number) {
    const values = await ui.openForm({ title: 'New contact', fields: contactFields, values: {} })
    if (values) await data.guard(() => data.create('contact', { client_id: clientId, ...prepare(values, contactFields) }))
  }

  async function editContact(contact: Contact) {
    const values = await ui.openForm({ title: 'Edit contact', fields: contactFields, values: { ...contact } })
    if (values) await data.guard(() => data.save('contact', contact, prepare(values, contactFields) as Partial<Contact>))
  }

  async function newProject(clientId: number) {
    const values = await ui.openForm({ title: 'New project', fields: projectFields, values: { status: '' } })
    if (values) await data.guard(() => data.create('project', { client_id: clientId, ...prepare(values, projectFields) }))
  }

  async function editProject(project: Project) {
    const values = await ui.openForm({ title: 'Edit project', fields: projectFields, values: { ...project, ongoing: Boolean(project.ongoing) } })
    if (values) await data.guard(() => data.save('project', project, prepare(values, projectFields) as Partial<Project>))
  }

  async function newProduct() {
    const values = await ui.openForm({ title: 'New product', fields: productFields, values: { type: '' } })
    if (values) await data.guard(() => data.create('product', prepare(values, productFields)))
  }

  async function editProduct(product: Product) {
    const values = await ui.openForm({ title: 'Edit product', fields: productFields, values: { ...product } })
    if (values) await data.guard(() => data.save('product', product, prepare(values, productFields) as Partial<Product>))
  }

  return { newClient, editClient, newContact, editContact, newProject, editProject, newProduct, editProduct, addressKeys }
}
