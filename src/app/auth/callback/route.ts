import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';

export async function GET(request: Request) {
    const requestUrl = new URL(request.url);

    const code = requestUrl.searchParams.get('code');
    const errorParam = requestUrl.searchParams.get('error');
    const errorDescriptionParam = requestUrl.searchParams.get('error_description');

    if (errorParam || errorDescriptionParam) {
        console.error('Supabase OAuth Error:', errorParam, errorDescriptionParam);
    }

    const rawNext = requestUrl.searchParams.get('next') ?? '/';
    // Prevent open redirects
    const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

    if (code) {
        const supabase = await createClient();
        const { error, data } = await supabase.auth.exchangeCodeForSession(code);

        if (!error && data.session) {
            const user = data.session.user;

            // Ensure the user exists in public.users
            const { data: existingUser } = await supabase
                .from('users')
                .select('id, role_id')
                .eq('id', user.id)
                .maybeSingle();

            let roleId = existingUser?.role_id ?? 1;

            if (!existingUser) {
                const metadata = user.user_metadata || {};
                const fullName = metadata.full_name || metadata.name || '';

                let firstName = 'Google';
                let lastName = 'User';

                if (fullName) {
                    const nameParts = fullName.trim().split(/\s+/);
                    firstName = nameParts[0] || 'Google';
                    lastName = nameParts.slice(1).join(' ') || 'User';
                }

                await supabase.from('users').insert({
                    id: user.id,
                    email: user.email,
                    first_name: firstName,
                    last_name: lastName,
                    phone_number: '0000000000',
                    role_id: 1, // Default to Pending Approval until approved by a System Admin
                    password: 'google-oauth-managed',
                });
                roleId = 1;
            }

            const destination = roleId <= 1 ? '/pending-approval' : next;
            return NextResponse.redirect(`${requestUrl.origin}${destination}`);
        }
    }

    return NextResponse.redirect(`${requestUrl.origin}/login?error=Could not authenticate with provider`);
}
