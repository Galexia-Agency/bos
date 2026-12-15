import { describe, expect, it } from 'vitest'
import { cardInsert, clientUpdate, contactInsert, productInsert, projectInsert, projectUpdate } from '../server/lib/validation'
import { between, initialPositions, positionAt } from '../shared/position'
import { projectOngoingLabel } from '../shared/models/fields'

const project = { client_id: 1, name: ' Site ', status: 'On-Going' as const }

describe('validation derived from the schema', () => {
  it('trims names and turns blank optional values into null', () => {
    const parsed = projectInsert.parse({ ...project, php: '', project_url: '', start_date: '' })
    expect(parsed).toMatchObject({ name: 'Site', php: null, project_url: null, start_date: null })
  })
  it('rejects statuses and PHP versions outside the options', () => {
    expect(projectInsert.safeParse({ ...project, status: 'Live' }).success).toBe(false)
    expect(projectInsert.safeParse({ ...project, php: '5.6' }).success).toBe(false)
  })
  it('normalises money to decimal strings and checkbox values to numbers', () => {
    expect(projectInsert.parse({ ...project, bb_revenue: 12.5, ongoing: true })).toMatchObject({ bb_revenue: '12.50', ongoing: 1 })
    expect(projectInsert.safeParse({ ...project, bb_revenue: '£12' }).success).toBe(false)
    expect(productInsert.parse({ name: 'Care plan', type: 'Monthly', price: '9' }).price).toBe('9.00')
  })
  it('accepts several comma-separated contact emails and rejects bad ones', () => {
    expect(contactInsert.parse({ client_id: 1, f_name: 'Sam', email: 'A@x.test, b@y.test' }).email).toBe('a@x.test, b@y.test')
    expect(contactInsert.safeParse({ client_id: 1, f_name: 'Sam', email: 'a@x.test, nope' }).success).toBe(false)
  })
  it('requires the version on updates, accepts partial changes and refuses to move a row', () => {
    expect(projectUpdate.safeParse({ name: 'New' }).success).toBe(false)
    expect(projectUpdate.parse({ version: 2, name: 'New' })).toEqual({ version: 2, name: 'New' })
    expect(projectUpdate.parse({ version: 2, client_id: 9 })).toEqual({ version: 2 })
    expect(clientUpdate.parse({ version: 1, billing_email: 'A@Example.com' }).billing_email).toBe('a@example.com')
  })
  it('refuses embedded base64 images in card descriptions', () => {
    const card = { title: 'Card' }
    expect(cardInsert.safeParse({ ...card, description: '<p><img src="data:image/png;base64,AAAA"></p>' }).success).toBe(false)
    expect(cardInsert.safeParse({ ...card, description: '<p><img src="/api/images/abc"></p>' }).success).toBe(true)
  })
})

describe('positions', () => {
  it('keeps order when inserting between, first and last', () => {
    const start = initialPositions(3)
    const sorted = [positionAt(start, 0), ...start, positionAt(start, 3), positionAt(start, 1)].sort()
    expect(sorted).toHaveLength(6)
    expect(new Set(sorted).size).toBe(6)
    expect(between(start[0]!, start[1]!) > start[0]! && between(start[0]!, start[1]!) < start[1]!).toBe(true)
  })
})

it('labels the ongoing checkbox from the start date', () => {
  const now = new Date('2026-06-01')
  expect(projectOngoingLabel('2026-12-01', now)).toBe('Is this an ongoing project?')
  expect(projectOngoingLabel('2020-01-01', now)).toBe('Was this an ongoing project?')
})
