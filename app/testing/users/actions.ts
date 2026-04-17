'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'

const TEST_PASSWORD = 'TempPass123!'

const TEST_USERS = Array.from({ length: 8 }, (_, i) => {
  const n = i + 1
  return {
    email: `test.golfer${n}@example.test`,
    password: TEST_PASSWORD,
    first_name: 'Test',
    last_name: `Golfer${n}`,
  }
})

export async function createTestUsersAction() {
  await requireAdmin()
  const supabaseAdmin = createAdminClient()

  const { data: listData, error: listError } = await supabaseAdmin.auth.admin.listUsers()

  if (listError) {
    throw new Error(listError.message)
  }

  for (const user of TEST_USERS) {
    const existing = listData.users.find((u) => u.email === user.email)

    if (existing) {
      const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
        email: user.email,
        password: user.password,
        user_metadata: {
          first_name: user.first_name,
          last_name: user.last_name,
        },
        email_confirm: true,
      })

      if (updateError) {
        throw new Error(updateError.message)
      }
      continue
    }

    const { error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: user.email,
      password: user.password,
      email_confirm: true,
      user_metadata: {
        first_name: user.first_name,
        last_name: user.last_name,
      },
    })

    if (createError) {
      throw new Error(createError.message)
    }
  }

  revalidatePath('/testing/users')
}

export async function deleteTestUsersAction() {
  await requireAdmin()
  const supabaseAdmin = createAdminClient()

  const { data, error } = await supabaseAdmin.auth.admin.listUsers()
  if (error) {
    throw new Error(error.message)
  }

  const targetEmails = new Set(TEST_USERS.map((u) => u.email))

  for (const user of data.users) {
    if (!user.email || !targetEmails.has(user.email)) continue

    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(user.id)
    if (deleteError) {
      throw new Error(deleteError.message)
    }
  }

  revalidatePath('/testing/users')
}
