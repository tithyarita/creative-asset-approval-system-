import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://nembfxarpwvzztepxnzf.supabase.co';
const supabaseKey = 'sb_publishable_370JxmABjKaRm5gLqnMjnw_wmdWZXZJ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  const { data, error } = await supabase
    .from('projects')
    .select('project_name, status')
    .limit(10);
  
  if (error) {
    console.error('Error fetching projects:', error);
  } else {
    console.log('Projects list:', data);
  }
}

run();
