set -e
D=scripts/migrate/core
declare -A MAP=( [1116_add_trust_wmb_source_relation]=1137 [1117_create_comm_interaction]=1138 [1118_rename_member_status_scan_cron]=1139 [1119_cleanup_resurrected_member_status_scan]=1140 [1120_reapply_comm_interaction]=1141 [1122_add_issue_reported_interaction_channel]=1142 [1123_add_letter_interaction_channel]=1143 [1124_add_provider_call_interaction_channel]=1144 [1126_add_contact_position]=1145 [1129_add_trust_benefit_color]=1146 [1130_add_trust_benefit_color]=1147 [1131_add_trust_benefit_show_on_worker_list]=1148 [1132_wmb_scan_scope]=1149 [1133_reapply_ebs]=1150 [1134_add_trust_benefit_provider]=1152 )
mkdir -p /tmp/bm && rm -rf /tmp/bm/core && mkdir /tmp/bm/core
for k in "${!MAP[@]}"; do git show bao:$D/$k.ts > /tmp/bm/core/${MAP[$k]}_${k#*_}.ts; done
for n in 1151 1186 1189 1190 1191 1192 1193 1194 1195 1196 1197 1198 1199 1200 1201 1202 1203 1204 1205 1206 1207 1208 1219 1220 1221 1222 1223 1224 1225 1226 1227; do f=$(git ls-tree --name-only bao $D/ | grep "/${n}_"); git show bao:$f > /tmp/bm/core/$(basename $f); done
# reset core to main
git rm -rq --cached $D -f >/dev/null 2>&1 || true
rm -rf $D
git checkout HEAD -- $D
git show bao:$D/1013_charge_plugin_account_name_states.ts > $D/1013_charge_plugin_account_name_states.ts
cp /tmp/bm/core/*.ts $D/
git add -A $D
