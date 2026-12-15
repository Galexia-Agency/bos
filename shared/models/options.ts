// Dropdown options live in one place. The Drizzle columns, validation and forms all read from here.
export const PROJECT_STATUSES = [
  'Hot Lead', 'Cold Lead', 'Development', 'Ad-Hoc', 'Paused', 'In House', 'On-Going', 'Closed Lead', 'Completed', 'Cancelled'
] as const

export const PHP_VERSIONS = ['7.3', '7.4', '8.0', '8.1', '8.2', '8.3', '8.4', '8.5', '8.6'] as const

export const PRODUCT_TYPES = ['One-off', 'Monthly', 'Yearly'] as const

export const CONTACT_TITLES = ['Male', 'Female', 'Other'] as const

export const TRANSACTION_KINDS = ['income', 'expense'] as const
