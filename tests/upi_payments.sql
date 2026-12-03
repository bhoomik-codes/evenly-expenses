-- Runs with Supabase roles and rolls the synthetic test ledger/profile data back.
begin;
set local role authenticated;
do $$
declare owner_id uuid:=gen_random_uuid(); recipient_id uuid:=gen_random_uuid(); sender_id uuid:=gen_random_uuid(); outside_id uuid:=gen_random_uuid();
 g uuid; usd uuid; token uuid; exp uuid; req uuid; other_req uuid; settlement uuid;
 state jsonb; ledger jsonb; caught boolean; all_history jsonb; checked boolean;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 g:=public.evenly_create_group('UPI test group','Trip','INR','Owner'); token:=public.evenly_invite(g);
 usd:=public.evenly_create_group('Currency test','Trip','USD','Owner');
 caught:=false;
 begin perform public.evenly_expense_payment(usd,gen_random_uuid()); exception when invalid_parameter_value then caught:=true; end;
 if not caught then raise exception 'Non-INR group accepted'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',recipient_id,'role','authenticated')::text,true);
 perform public.evenly_join(token,'Expense payer'); perform public.evenly_save_upi_profile('payee.test@invalidfixture');
 if public.evenly_upi_profile()->>'upi_id' is distinct from 'payee.test@invalidfixture' then raise exception 'Own UPI profile missing'; end if;
 caught:=false;
 begin perform public.evenly_save_upi_profile('injected&am=100@invalidfixture'); exception when invalid_parameter_value then caught:=true; end;
 if not caught then raise exception 'Address accepted unsafe URI chars'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',sender_id,'role','authenticated')::text,true);
 perform public.evenly_join(token,'Expense participant');
 if public.evenly_upi_profile()->>'upi_id' is not null then raise exception 'Profile leaking to another account'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',recipient_id,'role','authenticated')::text,true);
 exp:=public.evenly_save(g,null,'expense','Canteen','','Food',10001,recipient_id,jsonb_build_object(recipient_id::text,5000,sender_id::text,5001),null,current_date);
 caught:=false;
 begin perform public.evenly_expense_payment(g,exp); exception when invalid_parameter_value then caught:=true; end;
 if not caught then raise exception 'Receiver able to initiate their own repayment'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',sender_id,'role','authenticated')::text,true);
 state:=public.evenly_expense_payment(g,exp); req:=(state->>'id')::uuid;
 if state->>'upi_id' is distinct from 'payee.test@invalidfixture' or state->>'amount' is distinct from '5001'
 or state->>'recipient_id' is distinct from recipient_id::text then raise exception 'Incorrect immutable payment terms: %',state; end if;
 if public.evenly_expense_payment(g,exp)->>'id' is distinct from req::text then raise exception 'Duplicate ready request'; end if;
 caught:=false;
 begin perform public.evenly_update_payment(g,req,'confirm'); exception when insufficient_privilege then caught:=true; end;
 if not caught then raise exception 'Payer incorrectly permitted to confirm'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 if public.evenly_group_payments(g)->0->>'upi_id' is not null then raise exception 'Address visible to uninvolved group member'; end if;
 caught:=false;
 begin perform public.evenly_update_payment(g,req,'confirm'); exception when insufficient_privilege then caught:=true; end;
 if not caught then raise exception 'Owner incorrectly permitted to confirm another user’s repayment'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',outside_id,'role','authenticated')::text,true);
 caught:=false;
 begin perform public.evenly_group_payments(g); exception when insufficient_privilege then caught:=true; end;
 if not caught then raise exception 'Outsider obtained group payment list'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',recipient_id,'role','authenticated')::text,true);
 perform public.evenly_save_upi_profile(null);
 if public.evenly_upi_profile()->>'upi_id' is not null then raise exception 'Delete did not clear profile'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',sender_id,'role','authenticated')::text,true);
 state:=public.evenly_group_payments(g)->0;
 if state->>'upi_id' is not null or state->>'stale' is distinct from 'true' then raise exception 'Stale request exposed cleared ID'; end if;
 state:=public.evenly_expense_payment(g,exp); other_req:=(state->>'id')::uuid;
 if other_req=req or state->>'stale' is distinct from 'false' or state->>'upi_id' is not null then raise exception 'Expected a new external-payment request'; end if;
 state:=public.evenly_update_payment(g,other_req,'sent');
 if state->>'status' is distinct from 'sent' then raise exception 'Payment not sent'; end if;
 if jsonb_array_length(public.evenly_group(g)->'entries')<>1 then raise exception 'Sent payment touched the ledger prematurely'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 caught:=false;
 begin perform public.evenly_remove(g,exp); exception when invalid_parameter_value then caught:=true; end;
 if not caught then raise exception 'Could remove expense with a pending repayment'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',recipient_id,'role','authenticated')::text,true);
 state:=public.evenly_update_payment(g,other_req,'reject');
 if state->>'status' is distinct from 'rejected' then raise exception 'Rejection did not update status'; end if;
 perform public.evenly_save(g,exp,'expense','Canteen','','Food',10002,recipient_id,jsonb_build_object(recipient_id::text,5000,sender_id::text,5002),null,current_date);

 perform set_config('request.jwt.claims',jsonb_build_object('sub',sender_id,'role','authenticated')::text,true);
 state:=public.evenly_expense_payment(g,exp); req:=(state->>'id')::uuid;
 if req=other_req or state->>'amount' is distinct from '5002' then raise exception 'Reissued payment must derive latest share'; end if;
 perform public.evenly_update_payment(g,req,'sent');

 perform set_config('request.jwt.claims',jsonb_build_object('sub',recipient_id,'role','authenticated')::text,true);
 state:=public.evenly_update_payment(g,req,'confirm'); settlement:=(state->>'settlement_id')::uuid;
 if settlement is null or state->>'status' is distinct from 'confirmed' then raise exception 'Recipient could not confirm repayment'; end if;
 if public.evenly_update_payment(g,req,'confirm')->>'settlement_id' is distinct from settlement::text then raise exception 'Idempotent confirmation failed'; end if;
 ledger:=public.evenly_group(g)->'entries';
 if jsonb_array_length(ledger)<>2 or not exists(
   select from jsonb_array_elements(ledger) e 
   where e->>'id'=settlement::text and e->>'payer'=sender_id::text and e->>'recipient'=recipient_id::text and e->>'amount'='5002'
 ) then raise exception 'Confirmation did not create exactly one correct settlement'; end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 caught:=false;
 begin perform public.evenly_remove(g,settlement); exception when invalid_parameter_value then caught:=true; end;
 if not caught then raise exception 'Confirmed settlement editable/removable'; end if;
 all_history:=public.evenly_activity(g);
 if all_history::text like '%invalidfixture%' then raise exception 'Activity leaked a UPI ID'; end if;
 select count(*)=1 into checked from jsonb_array_elements(all_history) e where e->>'action'='payment_recorded';
 if not checked then raise exception 'Expected one confirmation Activity event'; end if;
 if not exists(select from jsonb_array_elements(all_history) e where e->>'action'='payment_sent') then
  raise exception 'Missing pending Activity'; end if;
 if has_function_privilege('anon','public.evenly_group_payments(uuid)','EXECUTE') or
 has_table_privilege('authenticated','evenly_private.upi_profiles','SELECT') then raise exception 'Direct access was permitted'; end if;
end $$;
select 'UPI lifecycle, privacy and linked settlement verified' as checks;
rollback;
