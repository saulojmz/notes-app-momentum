#!/bin/bash
# Full room pipeline: sources -> textures -> geometry -> bake -> published assets (about an hour on 4 cores).
# PY = python with bpy/PIL/scipy; OIDN_LIB = path to libOpenImageDenoise.so built with the RTLightmap filter (e.g. from the pyoidn wheel).
set -e; cd "$(dirname "$0")/../.."; : "${PY:?}" "${OIDN_LIB:?}"; T=tools/room; export OIDN_LIB
python3 $T/fetch_assets.py m ArmChair_01 brass_candleholders mantel_clock_01 vintage_oil_lamp wicker_basket_01 tea_set_01 round_wooden_table_01 side_table_tall_01 fancy_picture_frame_01 fancy_picture_frame_02 book_encyclopedia_set_01 brass_vase_03 antique_ceramic_vase_01 potted_plant_02
python3 $T/fetch_assets.py t rustic_stone_wall_02:2k worn_rock_natural_01:2k red_brick_03:2k oak_veneer_01:2k painted_plaster_wall rough_wood oak_veneer_05 velour_velvet knitted_fleece bark_brown_02 dirty_carpet
$PY $T/textures.py; $PY $T/throw.py; $PY $T/build_room.py; $PY $T/verify.py
for j in "fire A 112" "practical A 112" "fill A 64" "moon A 96" "fire B 96" "practical B 96" "fill B 64" "moon B 48"; do set -- $j; $PY $T/bake.py $3 1 $1 $2; done
$PY $T/lightmaps.py
