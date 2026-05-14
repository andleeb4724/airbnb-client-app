import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { PropertyService } from 'src/app/services/property.service';

@Component({
  selector: 'app-add-property',
  templateUrl: './add-property.component.html',
  styleUrls: ['./add-property.component.css']
})
export class AddPropertyComponent {

  constructor(private propertyService: PropertyService, private router: Router) { }


  property: any = {
    title: '',
    description: '',
    pricePerNight: null,
    imageFile: null
  };

  onFileChange(event: any) {
    if (event.target.files.length > 0) {
      this.property.imageFile = event.target.files[0];
    }
  }

  onSubmit() {
    const formData = new FormData();
    formData.append('title', this.property.title);
    formData.append('description', this.property.description);
    formData.append('pricePerNight', this.property.pricePerNight);
    formData.append('imageFile', this.property.imageFile);

    this.propertyService.addProperty(formData).subscribe({
      next: (response) => {
        this.router.navigate(['/properties']);
      },
      error: (error) => {
        console.error('Error adding property:', error);
      }
    });
  }
}
