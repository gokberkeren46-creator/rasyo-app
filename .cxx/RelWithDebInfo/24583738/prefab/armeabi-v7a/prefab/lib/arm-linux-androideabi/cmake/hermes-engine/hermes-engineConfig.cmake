if(NOT TARGET hermes-engine::hermesvm)
add_library(hermes-engine::hermesvm SHARED IMPORTED)
set_target_properties(hermes-engine::hermesvm PROPERTIES
    IMPORTED_LOCATION "C:/Users/GokberkErenn/.gradle/caches/9.4.1/transforms/893b29d2f7f3129fe14a2eaa07172b29/transformed/hermes-android-260318099.0.5-release/prefab/modules/hermesvm/libs/android.armeabi-v7a/libhermesvm.so"
    INTERFACE_INCLUDE_DIRECTORIES "C:/Users/GokberkErenn/.gradle/caches/9.4.1/transforms/893b29d2f7f3129fe14a2eaa07172b29/transformed/hermes-android-260318099.0.5-release/prefab/modules/hermesvm/include"
    INTERFACE_LINK_LIBRARIES ""
)
endif()

