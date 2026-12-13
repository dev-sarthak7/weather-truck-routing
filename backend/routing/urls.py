from django.urls import path

from . import views

urlpatterns = [
    path("routes", views.plan),
    path("corridor", views.corridor),
    path("places", views.places),
]
